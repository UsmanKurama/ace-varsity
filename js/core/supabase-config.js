// ============================================
// SUPABASE CONFIGURATION — resilient initialization
// ============================================
// Previously this file did a single, instant, synchronous check for
// the CDN library and permanently gave up (showing a "Configuration
// Error" banner forever, until manual page reload) if it wasn't ready
// at that exact instant. On a real mobile connection, a single slow or
// dropped request to the CDN was enough to break auth on every page,
// with no recovery path. This version retries.

console.log('🔧 Loading Supabase config...');

const SUPABASE_URL = 'https://tdxvvurjzajilfltqrqj.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRkeHZ2dXJqemFqaWxmbHRxcnFqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY1MjQ0MjIsImV4cCI6MjEwMjEwMDQyMn0.yGGJSZukaRNLhXpm_azUbmpkQvS-yQKPe-ySNvkuvB0';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error('❌ Supabase credentials missing!');
}

function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('Failed to load script: ' + src));
        document.head.appendChild(s);
    });
}

// Polls for window.supabase.createClient becoming available, rather
// than checking once. The CDN <script> tag already in the page's
// <head> is usually done by the time this file runs, but "usually"
// isn't good enough — this covers the case where it's still finishing.
function waitForLibrary(maxWaitMs, intervalMs) {
    return new Promise((resolve) => {
        const start = Date.now();
        (function poll() {
            if (typeof window.supabase !== 'undefined' && typeof window.supabase.createClient === 'function') {
                resolve(true);
                return;
            }
            if (Date.now() - start >= maxWaitMs) {
                resolve(false);
                return;
            }
            setTimeout(poll, intervalMs);
        })();
    });
}

async function initSupabase() {
    // Attempt 1: the <script> tag already on the page (fast path — this
    // succeeds immediately in the overwhelming majority of loads).
    let ready = await waitForLibrary(3000, 150);

    // Attempt 2: something went wrong with that request specifically
    // (dropped connection, transient CDN hiccup). Inject a fresh,
    // cache-busted script tag and try again.
    if (!ready) {
        console.warn('⏳ Supabase library not ready yet — retrying with a fresh request...');
        try {
            await loadScriptOnce('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2?retry=' + Date.now());
            ready = await waitForLibrary(2500, 150);
        } catch (e) {
            console.warn('Retry via jsdelivr failed:', e.message);
        }
    }

    // Attempt 3: the CDN itself (jsdelivr) may be having a bad moment —
    // try a different CDN entirely before giving up.
    if (!ready) {
        console.warn('⏳ Retrying via a fallback CDN (unpkg)...');
        try {
            await loadScriptOnce('https://unpkg.com/@supabase/supabase-js@2');
            ready = await waitForLibrary(2500, 150);
        } catch (e) {
            console.warn('Retry via unpkg failed:', e.message);
        }
    }

    if (!ready) {
        throw new Error('Supabase library failed to load after multiple attempts.');
    }

    const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    window.supabase = client;
    console.log('✅ Supabase initialized successfully');
    return client;
}

// Other scripts (auth.js, and any page-level inline script) should
// `await window.supabaseReady` before touching `supabase.auth` /
// `supabase.from`, instead of assuming it's synchronously available.
// This promise resolves once initialization genuinely succeeds, or
// rejects once every retry above has been exhausted — never before.
window.supabaseReady = initSupabase().catch((err) => {
    console.error('❌ Supabase failed to initialize after all retries:', err);
    throw err;
});
