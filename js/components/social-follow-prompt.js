(function () {
  'use strict';

  if (window.AVSocialFollowPrompt) return;

  var accountUsername = 'acevarsityng';
  var followRewardActivity = 'follow_acevarsity_account';
  var socials = [
    { name: 'YouTube', handle: '@AceVarsityNG', icon: 'fab fa-youtube', url: 'http://www.youtube.com/@AceVarsityNG' },
    { name: 'WhatsApp Channel', handle: 'Updates and resources', icon: 'fab fa-whatsapp', url: 'https://whatsapp.com/channel/0029Vb7udfYH5JLwNnR3Um2W' },
    { name: 'X', handle: '@acevarsityng', icon: 'fab fa-twitter', url: 'https://x.com/acevarsityng' },
    { name: 'Instagram', handle: '@acevarsityng', icon: 'fab fa-instagram', url: 'https://www.instagram.com/acevarsityng?lqvp=aW9wbjcyN2R2bDBt&utm_source=qr' },
    { name: 'LinkedIn', handle: 'Ace Varsity', icon: 'fab fa-linkedin', url: 'https://www.linkedin.com/company/ace-varsity/' },
    { name: 'Telegram Channel', handle: '@acevarsityng', icon: 'fab fa-telegram', url: 'https://t.me/acevarsityng' },
    { name: 'Telegram Group', handle: 'Join the student community', icon: 'fab fa-telegram', url: 'https://t.me/+UhGdC7k2tv8wODI0' },
    { name: 'TikTok', handle: '@acevarsityng', icon: 'fab fa-tiktok', url: 'https://www.tiktok.com/@acevarsityng?_r=1&_t=ZS-9CAEisI7BeH' },
    { name: 'WhatsApp Community', handle: 'Join the community', icon: 'fab fa-whatsapp', url: 'https://chat.whatsapp.com/IuvpHR31Hao2jUMhLMMFPR' }
  ];

  function node(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function profileFollowCard() {
    var card = node('section', 'av-social-prompt__profile');
    card.setAttribute('aria-label', 'Follow Ace Varsity on Ace Varsity');
    var avatar = node('span', 'av-social-prompt__profile-avatar', 'A');
    avatar.setAttribute('aria-hidden', 'true');
    var copy = node('span', 'av-social-prompt__profile-copy');
    copy.appendChild(node('span', 'av-social-prompt__profile-name', 'Ace Varsity'));
    copy.appendChild(node('span', 'av-social-prompt__profile-handle', '@' + accountUsername));
    copy.appendChild(node('span', 'av-social-prompt__profile-status', 'Follow us on Ace Varsity to earn 50 Ace Points once.'));

    var actions = node('span', 'av-social-prompt__profile-actions');
    var profile = node('a', 'av-social-prompt__profile-link', 'View profile');
    profile.href = '/pages/profile/view.html?u=' + encodeURIComponent(accountUsername);
    var follow = node('button', 'av-social-prompt__profile-follow', 'Loading…');
    follow.type = 'button';
    follow.disabled = true;
    follow.setAttribute('aria-pressed', 'false');
    actions.append(profile, follow);
    card.append(avatar, copy, actions);
    return { card: card, status: copy.lastChild, button: follow, pending: null };
  }

  function closeDialog(dialog) {
    if (typeof dialog.close === 'function') dialog.close();
    else {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    }
  }

  async function awardFollowPoints(profile, status) {
    if (!window.AVRewards || typeof window.AVRewards.track !== 'function') {
      status.textContent = 'You are following @' + accountUsername + '. Ace Points could not be confirmed right now.';
      return;
    }
    try {
      var result = await window.AVRewards.track(followRewardActivity, {
        refType: 'profile',
        refId: profile.id
      });
      if (result && result.status === 'awarded') {
        status.textContent = 'You are following @' + accountUsername + '. +50 Ace Points earned!';
      } else if (result && ['already_awarded', 'already_earned', 'duplicate'].indexOf(result.status) !== -1) {
        status.textContent = 'You are following @' + accountUsername + '. Your one-time reward was already claimed.';
      } else if (result && result.status === 'error') {
        status.textContent = 'You are following @' + accountUsername + '. Ace Points could not be confirmed right now.';
      } else {
        status.textContent = 'You are following @' + accountUsername + '.';
      }
    } catch (error) {
      console.error('Could not claim the Ace Varsity follow reward:', error);
      status.textContent = 'You are following @' + accountUsername + '. Ace Points could not be confirmed right now.';
    }
  }

  async function loadProfileFollow(followCard) {
    var status = followCard.status;
    var button = followCard.button;
    try {
      await window.supabaseReady;
      var auth = await window.supabase.auth.getUser();
      var user = auth && auth.data && auth.data.user;
      if (auth.error || !user) throw new Error('You must be signed in to follow this profile.');

      var result = await window.supabase.from('public_profiles')
        .select('id, full_name, username, avatar_url')
        .eq('username', accountUsername)
        .maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) throw new Error('The Ace Varsity profile is unavailable.');
      var profile = result.data;
      var name = profile.full_name || 'Ace Varsity';
      followCard.card.querySelector('.av-social-prompt__profile-name').textContent = name;
      var profileLink = followCard.card.querySelector('.av-social-prompt__profile-link');
      profileLink.href = '/pages/profile/view.html?u=' + encodeURIComponent(profile.username || accountUsername);
      if (profile.avatar_url && (/^https:\/\//i.test(profile.avatar_url) || /^\/(?!\/)/.test(profile.avatar_url))) {
        var image = node('img', 'av-social-prompt__profile-avatar');
        image.src = profile.avatar_url;
        image.alt = '';
        followCard.card.replaceChild(image, followCard.card.firstChild);
      }

      if (profile.id === user.id) {
        button.textContent = 'Your account';
        button.disabled = true;
        followCard.card.classList.add('is-own-profile');
        status.textContent = 'This is your Ace Varsity profile.';
        return;
      }

      var existing = await window.supabase.from('follows').select('id')
        .eq('follower_id', user.id).eq('following_id', profile.id).maybeSingle();
      if (existing.error) throw existing.error;
      var following = !!existing.data;
      button.textContent = following ? 'Following' : 'Follow';
      button.setAttribute('aria-pressed', String(following));
      button.classList.toggle('is-following', following);
      button.disabled = false;
      button.addEventListener('click', async function () {
        if (button.disabled) return;
        button.disabled = true;
        var action = (async function () {
          var wasFollowing = button.getAttribute('aria-pressed') === 'true';
          try {
            if (wasFollowing) {
              var removed = await window.supabase.from('follows').delete()
                .eq('follower_id', user.id).eq('following_id', profile.id);
              if (removed.error) throw removed.error;
              button.textContent = 'Follow';
              button.setAttribute('aria-pressed', 'false');
              button.classList.remove('is-following');
              status.textContent = 'You are no longer following @' + accountUsername + '.';
            } else {
              var inserted = await window.supabase.from('follows')
                .insert({ follower_id: user.id, following_id: profile.id });
              if (inserted.error && inserted.error.code !== '23505') throw inserted.error;
              button.textContent = 'Following';
              button.setAttribute('aria-pressed', 'true');
              button.classList.add('is-following');
              status.textContent = 'Following @' + accountUsername + '. Adding your one-time reward…';
              await awardFollowPoints(profile, status);
            }
          } catch (error) {
            console.error('Could not update Ace Varsity follow:', error);
            status.textContent = 'Could not update your follow. Please try again.';
          } finally {
            button.disabled = false;
          }
        })();
        followCard.pending = action;
        try {
          await action;
        } finally {
          if (followCard.pending === action) followCard.pending = null;
        }
      });
      status.textContent = following
        ? 'You are following @' + accountUsername + '. Checking your one-time Ace Points reward…'
        : 'Follow us on Ace Varsity to earn 50 Ace Points once.';
      if (following) {
        followCard.pending = awardFollowPoints(profile, status);
        try { await followCard.pending; }
        finally { followCard.pending = null; }
      }
    } catch (error) {
      console.error('Could not load Ace Varsity profile follow:', error);
      status.textContent = error.message || 'Could not load the Ace Varsity profile.';
      button.textContent = 'Unavailable';
      button.disabled = true;
    }
  }

  function buildDialog() {
    var dialog = node('dialog', 'av-social-prompt');
    dialog.setAttribute('aria-labelledby', 'avSocialPromptTitle');
    dialog.setAttribute('aria-describedby', 'avSocialPromptIntro');

    var inner = node('div', 'av-social-prompt__inner');
    var top = node('div', 'av-social-prompt__top');
    var heading = document.createElement('div');
    heading.appendChild(node('p', 'av-social-prompt__eyebrow', 'Stay connected'));
    heading.appendChild(node('h2', 'av-social-prompt__title', 'Follow Ace Varsity'));
    heading.lastChild.id = 'avSocialPromptTitle';
    var close = node('button', 'av-social-prompt__close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close social links and continue');
    close.innerHTML = '<i class="fas fa-xmark" aria-hidden="true"></i>';
    close.addEventListener('click', function () { closeDialog(dialog); });
    top.append(heading, close);

    var intro = node('p', 'av-social-prompt__intro', 'Get study tips, new resources, exam updates and community news. Follow us on your favourite platform.');
    intro.id = 'avSocialPromptIntro';

    var featuredProfile = profileFollowCard();
    var links = node('div', 'av-social-prompt__links');
    socials.forEach(function (social) {
      var link = node('a', 'av-social-prompt__link');
      link.href = social.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      var icon = node('span', 'av-social-prompt__icon');
      var glyph = node('i', social.icon);
      glyph.setAttribute('aria-hidden', 'true');
      icon.appendChild(glyph);
      var copy = node('span', 'av-social-prompt__copy');
      copy.appendChild(node('span', 'av-social-prompt__name', social.name));
      copy.appendChild(node('span', 'av-social-prompt__handle', social.handle));
      link.append(icon, copy);
      links.appendChild(link);
    });

    var footer = node('div', 'av-social-prompt__footer');
    var proceed = node('button', 'av-social-prompt__continue', 'Continue to Ace Varsity');
    proceed.type = 'button';
    proceed.appendChild(document.createTextNode(' '));
    var arrow = node('i', 'fas fa-arrow-right');
    arrow.setAttribute('aria-hidden', 'true');
    proceed.appendChild(arrow);
    proceed.addEventListener('click', function () { closeDialog(dialog); });
    footer.appendChild(proceed);
    inner.append(top, featuredProfile.card, intro, links, footer);
    dialog.appendChild(inner);
    document.body.appendChild(dialog);
    return { dialog: dialog, followCard: featuredProfile };
  }

  var prompt;
  function show() {
    if (!prompt) prompt = buildDialog();
    return new Promise(function (resolve) {
      prompt.dialog.addEventListener('close', async function () {
        if (prompt.followCard.pending) await prompt.followCard.pending;
        resolve();
      }, { once: true });
      if (typeof prompt.dialog.showModal === 'function') prompt.dialog.showModal();
      else {
        prompt.dialog.setAttribute('open', '');
        prompt.dialog.style.position = 'fixed';
        prompt.dialog.style.inset = '50% auto auto 50%';
        prompt.dialog.style.transform = 'translate(-50%, -50%)';
        prompt.dialog.style.zIndex = '9999';
      }
      if (!prompt.profileLoad) prompt.profileLoad = loadProfileFollow(prompt.followCard);
    });
  }

  window.AVSocialFollowPrompt = { show: show };
})();
