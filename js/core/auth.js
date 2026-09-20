// ============================================
// SUPABASE AUTH FUNCTIONS - COMPLETE
// ============================================

// ============================================
// SUPABASE AUTH FUNCTIONS - COMPLETE
// ============================================

// Show the Configuration Error banner ONLY if initialization genuinely
// fails after all retries in supabase-config.js — never preemptively.
// (Previously this checked window.supabase.auth synchronously the
// instant this script ran, which — now that initialization is async —
// would almost always still be mid-flight at that point and show a
// false error on every normal page load.)
if (window.supabaseReady && typeof window.supabaseReady.catch === 'function') {
    window.supabaseReady.catch(() => {
        document.addEventListener('DOMContentLoaded', function() {
            const errorDiv = document.createElement('div');
            errorDiv.style.cssText = 'background:#EF444420;color:#EF4444;padding:20px;text-align:center;margin:20px;border-radius:8px;border:1px solid #EF4444;';
            errorDiv.innerHTML = `
                <h3>⚠️ Configuration Error</h3>
                <p>Authentication services are not available. Please refresh the page or contact support.</p>
                <button onclick="location.reload()" style="margin-top:10px;padding:8px 20px;background:#f59e0b;border:none;border-radius:4px;cursor:pointer;">Reload Page</button>
            `;
            document.body.prepend(errorDiv);
        });
    });
}

// ============================================
// READINESS GUARD
// ============================================
// Every exported function below calls this first — it now actually
// WAITS for initialization (including all retries) to finish, rather
// than checking once and giving up. Only throws if supabaseReady
// genuinely rejected.
async function ensureSupabaseReady() {
    try {
        await window.supabaseReady;
    } catch (e) {
        throw new Error('Authentication service failed to load. Please refresh the page and try again.');
    }
    if (typeof window.supabase === 'undefined' || typeof window.supabase.auth === 'undefined') {
        throw new Error('Authentication service failed to load. Please refresh the page and try again.');
    }
}

// ============================================
// SUPABASE AUTH FUNCTIONS - COMPLETE
// ============================================

// ===== SIGN UP =====
async function signUp(email, password, fullName, university) {
    try {
        await ensureSupabaseReady();
        const { data, error } = await supabase.auth.signUp({
            email: email,
            password: password,
            options: {
                data: {
                    full_name: fullName,
                    university: university || ''
                },
                emailRedirectTo: 'https://acevarsity.com.ng/pages/auth/login.html?verified=true'
            }
        });

        if (error) throw error;

        // NOTE: the profiles row is now created automatically by a
        // database trigger (see schema.sql) the instant the auth user
        // is created — this works even before email confirmation, so
        // it's no longer created here on the client. We still call
        // storeUserProfile() as a harmless best-effort sync in case the
        // user typed a fuller name/university than what's on the row yet.
        // This only works while signed in (RLS requires auth.uid() to
        // match), so skip it when email confirmation is pending and
        // there's no session yet — the trigger has already covered it.
        if (data.user && data.session) {
            await storeUserProfile(data.user.id, fullName, email, university);
        }

        return { 
            success: true, 
            user: data.user,
            session: data.session 
        };
    } catch (error) {
        console.error('Sign up error:', error);
        return { success: false, error: error.message };
    }
}

// ===== STORE USER PROFILE =====
async function storeUserProfile(userId, fullName, email, university) {
    try {
        await ensureSupabaseReady();
        const { error } = await supabase
            .from('profiles')
            .upsert({
                id: userId,
                full_name: fullName,
                email: email,
                university: university || '',
                updated_at: new Date().toISOString()
            });

        if (error) {
            console.error('Profile storage error:', error);
        }
        return { success: !error };
    } catch (error) {
        console.error('Profile storage error:', error);
        return { success: false };
    }
}

// ===== SIGN IN =====
async function signIn(email, password) {
    try {
        await ensureSupabaseReady();
        const { data, error } = await supabase.auth.signInWithPassword({
            email: email,
            password: password,
        });

        if (error) throw error;

        return { 
            success: true, 
            user: data.user,
            session: data.session 
        };
    } catch (error) {
        console.error('Sign in error:', error);
        return { success: false, error: error.message };
    }
}

// ===== SIGN OUT =====
async function signOut() {
    try {
        await ensureSupabaseReady();
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        return { success: true };
    } catch (error) {
        console.error('Sign out error:', error);
        return { success: false, error: error.message };
    }
}

// ===== GET CURRENT USER =====
async function getCurrentUser() {
    try {
        await ensureSupabaseReady();
        const { data: { user }, error } = await supabase.auth.getUser();
        if (error) throw error;
        return { success: true, user: user };
    } catch (error) {
        console.error('Get user error:', error);
        return { success: false, user: null };
    }
}

// ===== GET USER PROFILE =====
async function getUserProfile(userId) {
    try {
        await ensureSupabaseReady();
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .single();

        if (error) {
            // If profile doesn't exist, create one
            if (error.code === 'PGRST116') {
                // Get user data to create profile
                const userResult = await getCurrentUser();
                if (userResult.success && userResult.user) {
                    await storeUserProfile(
                        userResult.user.id,
                        userResult.user.user_metadata?.full_name || '',
                        userResult.user.email || '',
                        userResult.user.user_metadata?.university || ''
                    );
                    // Try again
                    const { data: retryData, error: retryError } = await supabase
                        .from('profiles')
                        .select('*')
                        .eq('id', userId)
                        .single();
                    if (!retryError) {
                        return { success: true, profile: retryData };
                    }
                }
                return { success: false, profile: null, error: 'Profile not found' };
            }
            return { success: false, profile: null, error: error.message };
        }

        return { success: true, profile: data };
    } catch (error) {
        console.error('Get profile error:', error);
        return { success: false, profile: null, error: error.message };
    }
}

// ===== UPDATE USER PROFILE =====
async function updateUserProfile(userId, updates) {
    try {
        await ensureSupabaseReady();
        const { data, error } = await supabase
            .from('profiles')
            .update({
                ...updates,
                updated_at: new Date().toISOString()
            })
            .eq('id', userId)
            .select()
            .single();

        if (error) throw error;
        return { success: true, profile: data };
    } catch (error) {
        console.error('Update profile error:', error);
        return { success: false, error: error.message };
    }
}

// ===== RESET PASSWORD =====
async function resetPassword(email) {
    try {
        await ensureSupabaseReady();
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: 'https://acevarsity.com.ng/pages/auth/reset-password.html'
        });
        
        if (error) throw error;
        return { success: true };
    } catch (error) {
        console.error('Reset password error:', error);
        return { success: false, error: error.message };
    }
}

// ===== UPDATE PASSWORD =====
async function updatePassword(newPassword) {
    try {
        await ensureSupabaseReady();
        const { error } = await supabase.auth.updateUser({
            password: newPassword
        });
        
        if (error) throw error;
        return { success: true };
    } catch (error) {
        console.error('Update password error:', error);
        return { success: false, error: error.message };
    }
}

// ===== GOOGLE SIGN IN =====
async function signInWithGoogle() {
    try {
        await ensureSupabaseReady();
        const { data, error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: 'https://acevarsity.com.ng/pages/auth/callback.html'
            }
        });
        
        if (error) throw error;
        return { success: true, url: data.url };
    } catch (error) {
        console.error('Google sign in error:', error);
        return { success: false, error: error.message };
    }
}

// ===== FACEBOOK SIGN IN =====
async function signInWithFacebook() {
    try {
        await ensureSupabaseReady();
        const { data, error } = await supabase.auth.signInWithOAuth({
            provider: 'facebook',
            options: {
                redirectTo: 'https://acevarsity.com.ng/pages/auth/callback.html'
            }
        });
        
        if (error) throw error;
        return { success: true, url: data.url };
    } catch (error) {
        console.error('Facebook sign in error:', error);
        return { success: false, error: error.message };
    }
}

// ===== CHECK AUTH STATUS =====
async function checkAuthStatus() {
    try {
        await ensureSupabaseReady();
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error) throw error;
        return { success: true, session: session, isAuthenticated: !!session };
    } catch (error) {
        console.error('Auth check error:', error);
        return { success: false, session: null, isAuthenticated: false };
    }
}

// ===== GET SESSION =====
async function getSession() {
    try {
        await ensureSupabaseReady();
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error) throw error;
        return { success: true, session: session };
    } catch (error) {
        console.error('Get session error:', error);
        return { success: false, session: null };
    }
}

// ===== REFRESH SESSION =====
async function refreshSession() {
    try {
        await ensureSupabaseReady();
        const { data: { session }, error } = await supabase.auth.refreshSession();
        if (error) throw error;
        return { success: true, session: session };
    } catch (error) {
        console.error('Refresh session error:', error);
        return { success: false, session: null };
    }
}

// Make functions globally available
window.signUp = signUp;
window.signIn = signIn;
window.signOut = signOut;
window.getCurrentUser = getCurrentUser;
window.getUserProfile = getUserProfile;
window.updateUserProfile = updateUserProfile;
window.resetPassword = resetPassword;
window.updatePassword = updatePassword;
window.signInWithGoogle = signInWithGoogle;
window.signInWithFacebook = signInWithFacebook;
window.storeUserProfile = storeUserProfile;
window.checkAuthStatus = checkAuthStatus;
window.getSession = getSession;
window.refreshSession = refreshSession;