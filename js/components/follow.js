/* Ace Varsity - shared follow component.
   Used by: pages/profile/connections.html, pages/profile/find-students.html
   Exposes window.AceFollow. Requires supabase-config.js + auth.js to be loaded first.

   Server rules (see docs/migrations/006): you can only create/delete rows where you
   are the follower, you can't follow yourself, and there are spam limits. This file
   only drives the UI; it never trusts the client for permissions. */
(function () {
  'use strict';

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  // Only allow https or same-site relative image URLs for avatars.
  var safeUrl = function (u) {
    if (!u) return '';
    u = String(u);
    return (/^https:\/\//i.test(u) || /^\/(?!\/)/.test(u)) ? u : '';
  };

  var sb = function () { return window.supabase; };

  async function ready() {
    try { await window.supabaseReady; } catch (e) { throw new Error('Service unavailable'); }
    if (!sb() || typeof sb().from !== 'function') throw new Error('Service unavailable');
    var res = await window.getCurrentUser();
    var user = res && res.success && res.user ? res.user : null;
    return { sb: sb(), userId: user ? user.id : null };
  }

  // Small, accessible toast (replaces alert()).
  function toast(msg, kind) {
    var host = document.getElementById('avToastHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'avToastHost';
      host.setAttribute('role', 'status');
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    var t = document.createElement('div');
    t.className = 'av-toast' + (kind ? ' ' + kind : '');
    t.textContent = msg;
    host.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 3200);
    setTimeout(function () { t.remove(); }, 3700);
  }

  function btnHTML(following) {
    return following
      ? '<i class="fas fa-user-check" aria-hidden="true"></i> <span>Following</span>'
      : '<i class="fas fa-user-plus" aria-hidden="true"></i> <span>Follow</span>';
  }

  function paintButton(btn, following, name) {
    btn.dataset.following = following ? '1' : '0';
    btn.classList.toggle('is-following', following);
    btn.setAttribute('aria-pressed', following ? 'true' : 'false');
    btn.setAttribute('aria-label', (following ? 'Unfollow ' : 'Follow ') + (name || 'this student'));
    btn.innerHTML = btnHTML(following);
  }

  // Create or remove a follow row. Throws with a readable message on failure.
  async function setFollow(client, myId, targetId, follow) {
    if (follow) {
      var ins = await client.from('follows').insert({ follower_id: myId, following_id: targetId });
      // 23505 = already following (double click / other tab): treat as success.
      if (ins.error && ins.error.code !== '23505') throw ins.error;
      // Following can unlock "Networker" achievements; fire and forget.
      try { client.rpc('check_and_award_achievements', { p_user_id: myId }).then(function () {}); } catch (e) {}
    } else {
      var del = await client.from('follows').delete()
        .eq('follower_id', myId).eq('following_id', targetId);
      if (del.error) throw del.error;
    }
  }

  function userCard(u, opts) {
    opts = opts || {};
    var name = u.full_name || u.username || 'Ace Varsity Student';
    var initial = (name.trim().charAt(0) || '?').toUpperCase();
    var avatar = safeUrl(u.avatar_url);
    var meta = [u.university, u.department, u.level].filter(Boolean).join(' • ');
    // Profile pages only exist for accounts with a username.
    var href = u.username
      ? '/pages/profile/view.html?u=' + encodeURIComponent(u.username)
      : (u.id && !u.created_at ? '/pages/profile/view.html?id=' + encodeURIComponent(u.id) : '');
    var open = href ? '<a class="av-user-main" href="' + esc(href) + '">' : '<div class="av-user-main">';
    var close = href ? '</a>' : '</div>';
    var badges = '';
    if (u.follows_me) badges += '<span class="av-pill">Follows you</span>';
    if (u.mutual_count > 0) badges += '<span class="av-pill soft">' + u.mutual_count + ' mutual</span>';
    var action = '';
    if (opts.showFollow !== false && opts.myId && u.id !== opts.myId) {
      action = '<button type="button" class="av-follow-btn' + (u.i_follow ? ' is-following' : '') + '" data-follow-id="' +
        esc(u.id) + '" data-name="' + esc(name) + '" data-following="' + (u.i_follow ? '1' : '0') +
        '" aria-pressed="' + (u.i_follow ? 'true' : 'false') + '" aria-label="' + (u.i_follow ? 'Unfollow ' : 'Follow ') + esc(name) + '">' +
        btnHTML(!!u.i_follow) + '</button>';
    }
    return '<li class="av-user">' + open +
      (avatar ? '<img class="av-avatar" src="' + esc(avatar) + '" alt="" loading="lazy" width="52" height="52">'
              : '<span class="av-avatar av-avatar-fallback" aria-hidden="true">' + esc(initial) + '</span>') +
      '<span class="av-user-text"><span class="av-user-name" data-av-uid="' + esc(u.id) + '">' + esc(name) + '</span>' +
      (u.username ? '<span class="av-user-handle">@' + esc(u.username) + '</span>' : '') +
      (meta ? '<span class="av-user-meta">' + esc(meta) + '</span>' : '') +
      (u.created_at ? '<span class="av-user-meta">Joined ' + esc(new Date(u.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })) + '</span>' : '') +
      (badges ? '<span class="av-badges">' + badges + '</span>' : '') +
      '</span>' + close + action + '</li>';
  }

  // Event delegation: one listener handles every follow button inside `root`,
  // including ones added later by "Load more". Updates the button optimistically
  // and rolls back (with a message) if the server refuses.
  function bind(root, ctx) {
    root.addEventListener('click', async function (e) {
      var btn = e.target.closest && e.target.closest('[data-follow-id]');
      if (!btn || !root.contains(btn) || btn.disabled) return;
      var targetId = btn.getAttribute('data-follow-id');
      var name = btn.getAttribute('data-name');
      var was = btn.dataset.following === '1';
      btn.disabled = true;
      paintButton(btn, !was, name);
      try {
        await setFollow(ctx.sb, ctx.userId, targetId, !was);
        document.dispatchEvent(new CustomEvent('acefollow:change', { detail: { targetId: targetId, following: !was } }));
      } catch (err) {
        paintButton(btn, was, name);
        var m = (err && err.message) || '';
        toast(/maximum|too quickly/i.test(m) ? m : 'Could not update. Please try again.', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  // Header/footer, same pattern the other pages use.
  function mountChrome() {
    fetch('/components/navbar.html').then(function (r) { return r.text(); }).then(function (html) {
      document.getElementById('nav-bar').innerHTML = html;
      var s = document.createElement('script'); s.src = '/js/components/navbar.js'; document.body.appendChild(s);
    });
    fetch('/components/footer.html').then(function (r) { return r.text(); }).then(function (html) {
      document.getElementById('footer').innerHTML = html;
      var s = document.createElement('script'); s.src = '/js/components/footer.js'; document.body.appendChild(s);
    });
  }

  window.AceFollow = {
    esc: esc, ready: ready, toast: toast, userCard: userCard, bind: bind,
    setFollow: setFollow, mountChrome: mountChrome
  };
})();
