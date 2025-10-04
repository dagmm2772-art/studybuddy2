// Simple in-browser NLP helpers and UI wiring
const notesEl = document.getElementById('notes');
const fileInput = document.getElementById('fileInput');
const loadFileBtn = document.getElementById('loadFileBtn');
const processBtn = document.getElementById('processBtn');
const summaryEl = document.getElementById('summary');
const flashcardsEl = document.getElementById('flashcards');
const quizzesEl = document.getElementById('quizzes');
const startStudyBtn = document.getElementById('startStudy');
const startQuizBtn = document.getElementById('startQuiz');
const studyModal = document.getElementById('studyModal');
const studyArea = document.getElementById('studyArea');
const closeStudy = document.getElementById('closeStudy');

loadFileBtn.addEventListener('click', async () => {
  if (!fileInput.files.length) return alert('Choose a file first');
  const file = fileInput.files[0];
  if (file.name.endsWith('.txt')) {
    const txt = await file.text();
    notesEl.value = txt;
  } else if (file.name.endsWith('.pdf')) {
    // use pdf.js to extract text
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({data: arrayBuffer});
    const pdf = await loadingTask.promise;
    let full = '';
    for (let i=1;i<=pdf.numPages;i++){
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map(it => it.str).join(' ');
      full += '\n\n'+pageText;
    }
    notesEl.value = full;
  } else {
    alert('Only .txt and .pdf supported in this demo.');
  }
});

function tokenizeWords(text){
  return text.toLowerCase().replace(/[^a-z0-9\s']/g,' ').split(/\s+/).filter(Boolean);
}
const STOP = new Set([
  'the','and','is','in','to','of','a','an','for','with','on','by','that','this','are','as','it','be','or','from',
  'at','which','was','were','has','have','but','not','they','their','its','can','may','will','we','you','i','he','she'
]);

function sentenceSplit(text){
  // a simple sentence splitter
  return text.replace(/\r/g,' ').split(/(?<=[.!?])\s+/).map(s=>s.trim()).filter(Boolean);
}

function summarize(text, sentenceCount=6){
  const sentences = sentenceSplit(text);
  const words = tokenizeWords(text).filter(w=>!STOP.has(w));
  const freq = {};
  words.forEach(w=>freq[w]=(freq[w]||0)+1);
  // sentence score = sum of freq of words in it
  const scored = sentences.map(s=>{
    const toks = tokenizeWords(s);
    let sc = 0;
    toks.forEach(t => { if (freq[t]) sc += freq[t]; });
    return {s,sc};
  });
  scored.sort((a,b)=>b.sc - a.sc);
  const top = scored.slice(0,sentenceCount).map(x=>x.s);
  // keep original order
  const ordered = sentences.filter(s=>top.includes(s)).slice(0,sentenceCount);
  return ordered.join(' ');
}

function topKeywords(text, n=12){
  const words = tokenizeWords(text).filter(w=>!STOP.has(w));
  const freq = {};
  words.forEach(w=>freq[w]=(freq[w]||0)+1);
  const arr = Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,n).map(x=>x[0]);
  return arr;
}

function generateFlashcards(text, count=8){
  const sentences = sentenceSplit(text).filter(s=>s.length>20);
  // score sentences
  const kw = topKeywords(text, 40);
  const scored = sentences.map(s=>{
    const sL = s.toLowerCase();
    const score = kw.reduce((acc,k)=> acc + (sL.includes(k) ? 1 : 0), 0);
    return {s,score};
  }).filter(x=>x.score>0);
  scored.sort((a,b)=>b.score - a.score);
  const selected = scored.slice(0, count);
  // create cards by masking one strong keyword from each sentence
  const cards = selected.map(item=>{
    const k = topKeywords(item.s, 8).find(w => item.s.toLowerCase().includes(w));
    if(!k){ return {q:item.s, a:item.s}; }
    // mask occurrences (first occurrence)
    const regex = new RegExp('\\b' + k + '\\b','i');
    const q = item.s.replace(regex, '_____');
    return {q, a: k};
  });
  return cards;
}

function generateQuizzes(text, count=6){
  const sentences = sentenceSplit(text).filter(s=>s.length>30);
  const kw = topKeywords(text, 60);
  const quizzes = [];
  for (let s of sentences){
    if (quizzes.length >= count) break;
    const found = kw.find(k => s.toLowerCase().includes(k) && k.length>3);
    if (!found) continue;
    const regex = new RegExp('\\b' + found + '\\b','i');
    const question = s.replace(regex, '_____');
    // generate choices: correct + 3 random keywords
    const choices = [found];
    const pool = kw.filter(w=>w!==found);
    while (choices.length < 4 && pool.length){
      const idx = Math.floor(Math.random()*pool.length);
      choices.push(pool.splice(idx,1)[0]);
    }
    // shuffle
    for(let i=choices.length-1;i>0;i--){
      const j = Math.floor(Math.random()* (i+1));
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    quizzes.push({q:question, correct:found, choices});
  }
  return quizzes;
}

/* UI wiring */
processBtn.addEventListener('click', ()=>{
  const text = notesEl.value.trim();
  if (!text) return alert('Paste or load some notes first.');
  const length = parseInt(document.getElementById('summaryLength').value,10);
  const numFlash = parseInt(document.getElementById('numFlash').value,10) || 6;

  // summary
  const summaryText = summarize(text, length);
  summaryEl.textContent = summaryText;

  // flashcards
  const cards = generateFlashcards(text, numFlash);
  flashcardsEl.innerHTML = '';
  cards.forEach((c, i)=>{
    const div = document.createElement('div');
    div.className = 'flashcard';
    div.innerHTML = `<strong>Card ${i+1}</strong><p>${escapeHtml(c.q)}</p><details><summary>Answer</summary><p class="small">${escapeHtml(c.a)}</p></details>`;
    flashcardsEl.appendChild(div);
  });
  // quizzes
  const quizzes = generateQuizzes(text, Math.max(4, Math.floor(numFlash/2)));
  quizzesEl.innerHTML = '';
  quizzes.forEach((q,i)=>{
    const div = document.createElement('div');
    div.className = 'quiz-item';
    div.innerHTML = `<strong>Q${i+1}</strong><p>${escapeHtml(q.q)}</p><ol>${q.choices.map(ch=>`<li>${escapeHtml(ch)}</li>`).join('')}</ol>`;
    quizzesEl.appendChild(div);
  });

  // store for study
  window.__study_cards = cards;
  window.__study_quizzes = quizzes;
});

// Simple HTML escape
function escapeHtml(t){ return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// Study flow
startStudyBtn.addEventListener('click', ()=>{
  const cards = window.__study_cards || [];
  if (!cards.length) return alert('Generate flashcards first.');
  openStudyModal();
  studyArea.innerHTML = '';
  let idx = 0;
  const container = document.createElement('div');

  function render(){
    container.innerHTML = '';
    const c = cards[idx];
    const cardDiv = document.createElement('div');
    cardDiv.className = 'study-card';
    cardDiv.innerHTML = `<div class="small">Flashcard ${idx+1}/${cards.length}</div>
      <h3>${escapeHtml(c.q)}</h3>
      <div style="margin-top:12px">
        <button id="showAns">Show answer</button>
        <button id="good">I knew it</button>
        <button id="bad">I didn't</button>
      </div>
      <div id="ansArea" style="margin-top:12px"></div>`;
    container.appendChild(cardDiv);
    studyArea.appendChild(container);

    document.getElementById('showAns').addEventListener('click', ()=>{
      document.getElementById('ansArea').innerHTML = `<div class="small">Answer:</div><strong>${escapeHtml(c.a)}</strong>`;
    });
    document.getElementById('good').addEventListener('click', ()=>{
      idx = (idx+1) % cards.length;
      render();
    });
    document.getElementById('bad').addEventListener('click', ()=>{
      // if didn't know, push to end to review again soon
      cards.push(cards.splice(idx,1)[0]);
      render();
    });
  }
  render();
});

startQuizBtn.addEventListener('click', ()=>{
  const quizzes = window.__study_quizzes || [];
  if (!quizzes.length) return alert('Generate quizzes first.');
  openStudyModal();
  studyArea.innerHTML = '';
  let idx = 0;
  let score = 0;
  const container = document.createElement('div');

  function render(){
    container.innerHTML = '';
    const q = quizzes[idx];
    const cardDiv = document.createElement('div');
    cardDiv.className = 'study-card';
    cardDiv.innerHTML = `<div class="small">Quiz ${idx+1}/${quizzes.length}</div>
      <h3>${escapeHtml(q.q)}</h3>
      <div id="choices">${q.choices.map((ch,ci)=>`<button class="choice" data-i="${ci}" style="display:block;margin:6px 0">${escapeHtml(ch)}</button>`).join('')}</div>
      <div id="feedback" style="margin-top:10px"></div>`;
    container.appendChild(cardDiv);
    studyArea.appendChild(container);

    Array.from(container.querySelectorAll('.choice')).forEach(btn=>{
      btn.addEventListener('click', ()=>{
        const pick = btn.textContent;
        const fb = document.getElementById('feedback');
        if (pick.toLowerCase() === q.correct.toLowerCase()){
          fb.innerHTML = '<div class="small">Correct ✅</div>';
          score++;
        } else {
          fb.innerHTML = `<div class="small">Wrong — answer: <strong>${escapeHtml(q.correct)}</strong></div>`;
        }
        setTimeout(()=>{
          idx++;
          if (idx < quizzes.length) render();
          else {
            container.innerHTML = `<div class="study-card"><h3>Finished</h3><p class="small">Score: ${score}/${quizzes.length}</p></div>`;
          }
        }, 800);
      });
    });
  }
  render();
});

function openStudyModal(){ studyModal.classList.remove('hidden'); }
closeStudy.addEventListener('click', ()=> studyModal.classList.add('hidden'));
studyModal.addEventListener('click', (e)=> { if (e.target === studyModal) studyModal.classList.add('hidden'); });

/* initial small helper to populate with example text */
notesEl.value = `Paste your lecture notes or textbook excerpt here. Example:
Photosynthesis is the process by which green plants and some other organisms use sunlight to synthesize nutrients from carbon dioxide and water. It generally involves the green pigment chlorophyll and generates oxygen as a byproduct. The two main stages are the light dependent reactions and the Calvin cycle. In the light reactions, solar energy is captured and used to make ATP and NADPH. The Calvin cycle uses ATP and NADPH to fix CO2 into sugars.`;
