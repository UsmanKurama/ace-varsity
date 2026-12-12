(function () {
  'use strict';

  if (window.AVSocialFollowPrompt) return;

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
    close.addEventListener('click', function () { dialog.close(); });
    top.append(heading, close);

    var intro = node('p', 'av-social-prompt__intro', 'Get study tips, new resources, exam updates and community news. Follow us on your favourite platform.');
    intro.id = 'avSocialPromptIntro';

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
    proceed.addEventListener('click', function () { dialog.close(); });
    footer.appendChild(proceed);
    inner.append(top, intro, links, footer);
    dialog.appendChild(inner);
    document.body.appendChild(dialog);
    return dialog;
  }

  var dialog;
  function show() {
    if (!dialog) dialog = buildDialog();
    return new Promise(function (resolve) {
      dialog.addEventListener('close', resolve, { once: true });
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else {
        dialog.setAttribute('open', '');
        dialog.style.position = 'fixed';
        dialog.style.inset = '50% auto auto 50%';
        dialog.style.transform = 'translate(-50%, -50%)';
        dialog.style.zIndex = '9999';
      }
    });
  }

  window.AVSocialFollowPrompt = { show: show };
})();
