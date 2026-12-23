'use strict';

document.querySelectorAll('button.path-button[aria-controls]').forEach((button) => {
  button.addEventListener('click', () => {
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    const expanded = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!expanded));
    panel.hidden = expanded;
  });
});

const practice = document.getElementById('practice');
const progress = document.getElementById('lesson-progress');
practice.addEventListener('submit', (event) => event.preventDefault());
practice.addEventListener('change', (event) => {
  const input = event.target;
  if (!input.matches('input[type="radio"]')) return;
  const question = input.closest('fieldset');
  const correct = input.value === question.dataset.correct;
  question.querySelector('[role="status"]').textContent =
    (correct ? 'Correct. ' : 'Not quite. Try another answer. ') + question.dataset.explanation;
  const questions = [...practice.querySelectorAll('fieldset')];
  const answered = questions.filter((item) => item.querySelector(':checked')).length;
  const score = questions.filter((item) => item.querySelector(':checked')?.value === item.dataset.correct).length;
  progress.textContent = `${answered} of 3 questions answered. ${score} correct.` +
    (answered === 3 ? (score === 3 ? ' Lesson complete — well done!' : ' Revisit any answers using the explanations above.') : '');
});
practice.addEventListener('reset', () => {
  practice.querySelectorAll('.answer-feedback').forEach((feedback) => { feedback.textContent = ''; });
  progress.textContent = '0 of 3 questions answered.';
});
document.getElementById('close-lesson').addEventListener('click', () => {
  const button = document.querySelector('[aria-controls="learner-sample"]');
  document.getElementById('learner-sample').hidden = true;
  button.setAttribute('aria-expanded', 'false');
  button.focus();
});
