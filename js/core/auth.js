// ============================================
// SUPABASE AUTH FUNCTIONS - COMPLETE & FIXED
// ============================================

// Show a configuration warning only when the auth service truly fails.
if (window.supabaseReady && typeof window.supabaseReady.catch === 'function') {
  window.supabaseReady.catch(() => {
    document.addEventListener('DOMContentLoaded', function () {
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

async function signUp(email, password, fullName, university) {
  try {
    await ensureSupabaseReady();

    if (!email || !password || !fullName) {
      throw new Error('Email, password, and full name are required.');
    }

    const { data, error } = await supabase.auth.signUp({
      email: String(email).toLowerCase().trim(),
      password,
      options: {
        data: {
          full_name: String(fullName).trim(),
          university: String(university || '').trim()
        },
        emailRedirectTo: `${window.location.origin}/pages/auth/login.html?verified=true`
      }
    });

    if (error) throw error;

    if (data.user && data.session) {
      await storeUserProfile(data.user.id, fullName, email, university);
    }

    return {
      success: true,
      user: data.user,
      session: data.session,
      message: 'Account created successfully. Please check your email to confirm your account.'
    };
  } catch (error) {
    console.error('Sign up error:', error);
    return {
      success: false,
      error: error.message || 'Failed to create account. Please try again.'
    };
  }
}

async function storeUserProfile(userId, fullName, email, university) {
  try {
    await ensureSupabaseReady();

    if (!userId) {
      throw new Error('User ID is required.');
    }

    const { error } = await supabase
      .from('profiles')
      .upsert({
        id: userId,
        full_name: fullName || '',
        email: email || '',
        university: university || '',
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });

    if (error) {
      console.warn('Profile storage warning:', error.message);
    }

    return { success: !error };
  } catch (error) {
    console.error('Profile storage error:', error);
    return { success: false, error: error.message };
  }
}

async function signIn(email, password) {
  try {
    await ensureSupabaseReady();

    if (!email || !password) {
      throw new Error('Email and password are required.');
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(email).toLowerCase().trim(),
      password
    });

    if (error) {
      if (error.message.includes('Invalid login credentials')) {
        throw new Error('Invalid email or password. Please check and try again.');
      }
      if (/banned/i.test(error.message)) {
        throw new Error('This account has been suspended for breaking the Ace Varsity policies. Please contact support if you think this is a mistake.');
      }
      if (error.message.includes('Email not confirmed')) {
        throw new Error('Please confirm your email address before signing in.');
      }
      throw error;
    }

    try { localStorage.setItem('acevarsityAuthHint', '1'); } catch (e) { /* storage unavailable */ }
    // Save an institution the user added on the sign-up form (only if it matches this account).
    try {
      const school = JSON.parse(localStorage.getItem('avSchool') || 'null');
      if (school && school.n === data.user.user_metadata?.university) {
        const added = await supabase.rpc('add_institution', { p_name: school.n, p_type: school.t });
        if (!added.error) localStorage.removeItem('avSchool');
      }
    } catch (e) { /* never block sign-in */ }
    return {
      success: true,
      user: data.user,
      session: data.session
    };
  } catch (error) {
    console.error('Sign in error:', error);
    return {
      success: false,
      error: error.message || 'Failed to sign in. Please try again.'
    };
  }
}

async function signOut() {
  try {
    await ensureSupabaseReady();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    try { localStorage.removeItem('acevarsityAuthHint'); } catch (e) { /* storage unavailable */ }
    return { success: true };
  } catch (error) {
    console.error('Sign out error:', error);
    return { success: false, error: error.message };
  }
}

async function getCurrentUser() {
  try {
    await ensureSupabaseReady();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) {
      console.log('User check:', error.message);
      try { localStorage.removeItem('acevarsityAuthHint'); } catch (e) { /* storage unavailable */ }
      return { success: false, user: null };
    }
    try {
      if (user) localStorage.setItem('acevarsityAuthHint', '1');
      else localStorage.removeItem('acevarsityAuthHint');
    } catch (e) { /* storage unavailable */ }
    return { success: true, user };
  } catch (error) {
    console.error('Get user error:', error);
    return { success: false, user: null, error: error.message };
  }
}

async function getUserProfile(userId) {
  try {
    await ensureSupabaseReady();

    if (!userId) {
      throw new Error('User ID is required.');
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        const userResult = await getCurrentUser();
        if (userResult.success && userResult.user) {
          await storeUserProfile(
            userResult.user.id,
            userResult.user.user_metadata?.full_name || '',
            userResult.user.email || '',
            userResult.user.user_metadata?.university || ''
          );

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
      throw error;
    }

    return { success: true, profile: data };
  } catch (error) {
    console.error('Get profile error:', error);
    return { success: false, profile: null, error: error.message };
  }
}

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

async function resetPassword(email) {
  try {
    await ensureSupabaseReady();
    if (!email) throw new Error('Email is required.');

    const { error } = await supabase.auth.resetPasswordForEmail(
      String(email).toLowerCase().trim(),
      { redirectTo: `${window.location.origin}/pages/auth/update-password.html` }
    );

    if (error) throw error;
    return { success: true, message: 'Password reset email sent. Please check your inbox.' };
  } catch (error) {
    console.error('Reset password error:', error);
    return { success: false, error: error.message };
  }
}

async function updatePassword(newPassword) {
  try {
    await ensureSupabaseReady();
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;

    return { success: true, message: 'Password updated successfully.' };
  } catch (error) {
    console.error('Update password error:', error);
    return { success: false, error: error.message };
  }
}

async function signInWithGoogle() {
  try {
    await ensureSupabaseReady();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/pages/auth/callback.html`
      }
    });

    if (error) throw error;
    return { success: true, url: data.url };
  } catch (error) {
    console.error('Google sign in error:', error);
    return { success: false, error: error.message || 'Google sign in failed' };
  }
}

async function signInWithFacebook() {
  try {
    await ensureSupabaseReady();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'facebook',
      options: {
        redirectTo: `${window.location.origin}/pages/auth/callback.html`
      }
    });

    if (error) throw error;
    return { success: true, url: data.url };
  } catch (error) {
    console.error('Facebook sign in error:', error);
    return { success: false, error: error.message || 'Facebook sign in failed' };
  }
}

async function checkAuthStatus() {
  try {
    await ensureSupabaseReady();
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw error;
    return { success: true, session, isAuthenticated: !!session };
  } catch (error) {
    console.error('Auth check error:', error);
    return { success: false, session: null, isAuthenticated: false };
  }
}

async function getSession() {
  try {
    await ensureSupabaseReady();
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw error;
    return { success: true, session };
  } catch (error) {
    console.error('Get session error:', error);
    return { success: false, session: null, error: error.message };
  }
}

async function refreshSession() {
  try {
    await ensureSupabaseReady();
    const { data: { session }, error } = await supabase.auth.refreshSession();
    if (error) throw error;
    return { success: true, session };
  } catch (error) {
    console.error('Refresh session error:', error);
    return { success: false, session: null, error: error.message };
  }
}

async function verifyEmailToken(token, type) {
  try {
    await ensureSupabaseReady();
    const query = new URLSearchParams(window.location.search);
    const email = query.get('email');

    if (!token || !type || !email) {
      throw new Error('Email verification token is missing.');
    }

    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type
    });

    if (error) throw error;
    return { success: true, user: data.user, session: data.session };
  } catch (error) {
    console.error('Email verification error:', error);
    return { success: false, error: error.message };
  }
}

let authStateUnsubscribe = null;

async function subscribeToAuthChanges(callback) {
  try {
    await ensureSupabaseReady();

    if (authStateUnsubscribe) {
      authStateUnsubscribe();
    }

    authStateUnsubscribe = supabase.auth.onAuthStateChange((event, session) => {
      console.log('Auth state changed:', event);
      callback(event, session);
    });

    return { success: true };
  } catch (error) {
    console.error('Subscribe to auth changes error:', error);
    return { success: false, error: error.message };
  }
}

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
window.verifyEmailToken = verifyEmailToken;
window.subscribeToAuthChanges = subscribeToAuthChanges;

console.log('✅ Auth functions loaded successfully');
