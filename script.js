const navToggle = document.querySelector('.nav-toggle');
const navMenu = document.getElementById('primary-navigation');
if (navToggle && navMenu) {
  navToggle.addEventListener('click', () => {
    const expanded = navToggle.getAttribute('aria-expanded') === 'true';
    navToggle.setAttribute('aria-expanded', String(!expanded));
    navToggle.setAttribute('aria-label', expanded ? 'Open navigation' : 'Close navigation');
    navMenu.classList.toggle('open', !expanded);
  });
  navMenu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    navMenu.classList.remove('open');
    navToggle.setAttribute('aria-expanded', 'false');
    navToggle.setAttribute('aria-label', 'Open navigation');
  }));
}
const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();
const contactForm = document.getElementById('contactForm');
if (contactForm) contactForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!contactForm.reportValidity()) return;
  const data = new FormData(contactForm);
  const subject = encodeURIComponent('Website enquiry - ' + data.get('service'));
  const body = encodeURIComponent(
    'Name: ' + data.get('name') + '\nEmail: ' + data.get('email') +
    '\nService: ' + data.get('service') + '\n\nMessage:\n' + data.get('message')
  );
  const status = document.getElementById('formMessage');
  if (status) status.textContent = 'Your email app will open with the enquiry prepared. Please add the confirmed VallyTechSolutions email address before sending; no information is submitted to this website.';
  window.location.href = 'mailto:vallytechsolutions.bizassist26@outlook.com?subject=' + subject + '&body=' + body;
});