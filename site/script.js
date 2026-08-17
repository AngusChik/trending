const menuToggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('.site-nav');

menuToggle?.addEventListener('click', () => {
  const isOpen = navigation.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', String(isOpen));
});

navigation?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    navigation.classList.remove('open');
    menuToggle?.setAttribute('aria-expanded', 'false');
  });
});

document.querySelectorAll('.category').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('.category').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
  });
});

const velocityInput = document.querySelector('#velocity-input');
const engagementInput = document.querySelector('#engagement-input');
const ageInput = document.querySelector('#age-input');
const velocityOutput = document.querySelector('#velocity-output');
const engagementOutput = document.querySelector('#engagement-output');
const ageOutput = document.querySelector('#age-output');
const scoreOutput = document.querySelector('#score-output');
const scoreBar = document.querySelector('#score-bar');
const scoreLabel = document.querySelector('#score-label');

function compact(value) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}K` : String(value);
}

function updateScore() {
  const velocity = Number(velocityInput.value);
  const engagement = Number(engagementInput.value);
  const age = Number(ageInput.value);
  const velocityFactor = Math.min(velocity / 18000, 1.25);
  const engagementFactor = Math.min(engagement / 8, 1.25);
  const freshnessFactor = Math.exp(-age / 40);
  const score = Math.max(1, Math.min(100, Math.round(100 * velocityFactor * engagementFactor * freshnessFactor)));

  velocityOutput.value = compact(velocity);
  engagementOutput.value = `${engagement.toFixed(1)}%`;
  ageOutput.value = `${age}h`;
  scoreOutput.textContent = score;
  scoreBar.style.width = `${score}%`;
  scoreLabel.textContent = score >= 75 ? 'Breaking fast' : score >= 45 ? 'Gaining momentum' : 'Early signal';
}

[velocityInput, engagementInput, ageInput].forEach((input) => input?.addEventListener('input', updateScore));
updateScore();

document.querySelector('#year').textContent = new Date().getFullYear();
