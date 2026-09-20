// ============================================
// AUTH GUARD - Protect Routes
// ============================================

// Check if current page requires authentication
async function requireAuth(redirectUrl = '/pages/auth/login.html') {
    try {
        const result = await getCurrentUser();
        
        if (!result.success || !result.user) {
            // Store the current page to redirect back after login
            sessionStorage.setItem('redirectAfterLogin', window.location.pathname);
            window.location.href = redirectUrl;
            return false;
        }
        
        return true;
    } catch (error) {
        console.error('Auth guard error:', error);
        window.location.href = redirectUrl;
        return false;
    }
}

// Check if user is already authenticated (for login/signup pages)
async function redirectIfAuthenticated(redirectUrl = '/pages/auth/dashboard.html') {
    try {
        const result = await getCurrentUser();
        if (result.success && result.user) {
            window.location.href = redirectUrl;
            return true;
        }
        return false;
    } catch (error) {
        console.error('Redirect check error:', error);
        return false;
    }
}

// Logout function with redirect
async function logoutAndRedirect(redirectUrl = '/') {
    try {
        const result = await signOut();
        if (result.success) {
            window.location.href = redirectUrl;
        }
        return result;
    } catch (error) {
        console.error('Logout error:', error);
        return { success: false, error: error.message };
    }
}

// Make globally available
window.requireAuth = requireAuth;
window.redirectIfAuthenticated = redirectIfAuthenticated;
window.logoutAndRedirect = logoutAndRedirect;

// Auto-protect pages that have the data-protected attribute
document.addEventListener('DOMContentLoaded', async function() {
    const protectedPages = document.querySelectorAll('[data-protected="true"]');
    if (protectedPages.length > 0) {
        const isAuthenticated = await requireAuth();
        if (!isAuthenticated) {
            return;
        }
    }
});