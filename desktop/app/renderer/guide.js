/* How-to guide (in-app page with pictures) and the printable quick start. */
(function () {
'use strict';
const fig = (src, cap) => `<figure><img src="guide/${src}" alt="${cap}" loading="lazy"><figcaption>${cap}</figcaption></figure>`;
const S = [
  ['g-start', 'Start here', `
    <p>Sheet Scanner grades bubble answer sheets. You make an assessment and its answer key, print a class set of answer sheets, and scan the filled sheets with a document camera, a phone, or the copier. Scores are saved by <b>student ID only</b>, never names, on this computer.</p>
    <ol><li><b>Make</b> the assessment and answer key (Assessments tab).</li><li><b>Print</b> the answer sheets and hand them out with your test.</li><li><b>Scan</b> the filled sheets (Scan tab).</li><li><b>Review</b> anything the scanner wasn't sure about (Review tab).</li><li><b>Use the results</b>: scores, question analysis, gradebook file, result slips (Results tab).</li></ol>
    ${fig('home.png', 'The Home screen: the four steps, what needs your attention, and recent assessments.')}`],
  ['g-make', 'Make an assessment and its answer key', `<div class="two"><div>
    <ol><li>Open <b>Assessments</b> and click <b>New</b> (or pick one from <b>New from template</b>).</li>
    <li>Type a <b>Title</b> and any <b>Instructions</b> students should see on the sheet.</li>
    <li>Optional: add <b>Sections</b> (for example Vocabulary, Concepts). Each question can be put in a section; results show a score per section.</li>
    <li>Type the <b>Number of questions</b> (up to 100) and click <b>Set</b>. Pick the <b>Type for new questions</b> first if they aren't multiple choice. If you lower the number, questions are removed from the end, and you're asked first if they already have answers.</li>
    <li>For each question, click the correct answer. Or type the whole key in the key box, like <span class="kbd">BDACA TFTF</span>, and click <b>Fill key</b>: each letter fills the next question; a select-all question takes a group such as <span class="kbd">AC</span>.</li>
    <li>Change a question's <b>Type</b> (multiple choice, true/false, select all that apply, matching, short answer), <b>Choices</b>, <b>Points</b> or <b>Weight</b> in its row.</li>
    <li>Click <b>▾</b> at the end of a row for <b>partial credit</b> and <b>grading notes</b>. Notes print only on the instructor key.</li></ol>
    <p><b>Undo</b> takes back the last change. <b>Duplicate</b> copies an assessment; <b>Save as template</b> lets you start new ones from it.</p></div>
    <div>${fig('editor.png', 'Assessments: title, sections, sheet options, the question table and the live sheet preview.')}</div></div>`],
  ['g-print', 'Print the answer sheets', `<div class="two"><div>
    <ol><li>Check the preview on the right. It is exactly what prints.</li><li>Set <b>Copies</b>, then click <b>Print student sheets</b> (or <b>Student PDF</b> to save a PDF for the copier).</li>
    <li>Print the <b>Instructor key PDF</b> for yourself. It shows the filled-in key, partial credit and your notes. Never hand it out.</li></ol>
    <p><b>Printing tips:</b> "Fit to page" and photocopies are fine. Use plain white paper. Don't trim the edges; the four black squares in the corners must be on every copy.</p>
    <p><b>No names:</b> the sheet has no name line. Students write and bubble their 6-digit student ID.</p></div>
    <div>${fig('sheet.png', 'A printed answer sheet: QR code, student ID grid, and four corner squares the scanner uses to line up the page.')}</div></div>`],
  ['g-camera', 'Set up the camera (document camera or phone)', `<div class="two"><div>
    <p><b>Document camera:</b> plug it in by USB. The camera chip at the top right turns green when it's found. If you have more than one camera, choose it in <b>Settings → Cameras</b>.</p>
    <p><b>Google Pixel or other Android phone as the camera:</b></p>
    <ol><li>Connect the phone to the computer with a USB-C cable.</li><li>On the phone, tap the USB notification and choose <b>Webcam</b>.</li><li>Tap the webcam notification on the phone to switch to the <b>back camera</b> if it shows the front one.</li><li>In Sheet Scanner, open <b>Settings → Cameras</b>, click <b>Check again</b>, and choose the phone.</li></ol>
    <p><b>Position:</b> mount the phone or camera face-down about 12 to 16 inches above the desk, so a whole sheet fills most of the picture with a little space around it. A phone stand or a stack of books with the phone overhanging works.</p>
    <p><b>Light:</b> even light from above. Avoid a shadow from the phone or your hand across the sheet, and avoid shiny glare spots.</p></div>
    <div>${fig('settings.png', 'Settings → Cameras: every connected camera, its status and resolution, with troubleshooting steps.')}</div></div>`],
  ['g-scan', 'Scan the sheets', `<div class="two"><div>
    <ol><li>Open <b>Scan</b> and click <b>Start camera</b>.</li><li>Slide one sheet under the camera and <b>let go</b>. The outline turns orange while the scanner waits for the sheet to be still and sharp ("Hold still…", "Focusing…").</li>
    <li>The scanner finds the four black corner squares, boxes each one and outlines the page. It only takes the picture when all four corners are found. Follow the message on the picture: <b>Show all four corner squares</b>, <b>Move closer</b> or <b>Hold still</b>.</li><li>When the outline turns green, the scanner takes two quick pictures, combines them and plays a shutter click.</li><li>Check <b>Last sheet read</b>: green rings show what was read; orange boxes go to Review.</li><li>Remove the sheet and slide in the next one. The scanner won't read the same sheet twice.</li></ol>
    <p><b>Repeat sheets:</b> if a student ID already has a score for this assessment, the new sheet is not counted and you hear a low double buzz. To replace scores instead, or decide each time, change <b>Repeat sheets</b> in Settings.</p>
    <p><b>Written ID:</b> the boxes above the ID bubbles are a check. If the handwriting and the bubbles disagree (for example, the bubbled ID isn't on the roster but the written one is), the sheet goes to Review with the written number suggested.</p>
    <p><b>Not an answer sheet:</b> a page without the Sheet Scanner QR code and corner squares is skipped and listed as "Not an answer sheet".</p>
    <p><b>Copier PDFs and phone photos:</b> drop them in the box under the camera, or click it to choose files. One sheet per page or photo. Photos can be taken at an angle; keep all four corner squares in the picture.</p>
    <p><b>Sounds:</b> a rising chirp means scored; one low tone means it went to Review; a low double buzz means a repeat or not an answer sheet. Phones also vibrate. Turn sounds off in Settings. On an iPhone or iPad, the ring/silent switch mutes them.</p></div>
    <div>${fig('scan.png', 'Scan: live camera view on the left, the last sheet as read and the session list on the right.')}</div></div>`],
  ['g-review', 'Review what the scanner wasn\'t sure about', `<div class="two"><div>
    <p>Sheets go to Review for: a blank answer, two bubbles filled, a very light mark, an ID that couldn't be read, or an ID that isn't on a class roster. Everything else is scored automatically.</p>
    <ol><li>Open <b>Review</b>. The current question has a red outline.</li><li>Look at the picture, then press the letter (or number) you see and <span class="kbd">Enter</span>. <span class="kbd">Backspace</span> leaves it blank. <span class="kbd">↑</span> <span class="kbd">↓</span> move between questions.</li>
    <li>For IDs, type the 6 digits you see and press <span class="kbd">Enter</span>.</li><li>The buttons at the top settle many at once, such as <b>Leave all blank answers blank</b>.</li></ol>
    <p>Closing the app doesn't lose anything in Review.</p></div>
    <div>${fig('review.png', 'Review: the picture of each unclear question with its answer buttons; the outlined one takes keyboard input.')}</div></div>`],
  ['g-results', 'Results, gradebook and result slips', `<div class="two"><div>
    <ul><li><b>Scores</b> for every student ID, with the average, median, high and low, and a score chart.</li><li><b>Class</b>: pick a roster to see only that period and a list of IDs <b>not scanned yet</b>.</li>
    <li><b>Question analysis</b>: how many earned credit on each question and the most common wrong answer, for reteaching.</li><li><b>Email CSV files</b>: tick the files you want and press the button. On a phone or tablet, pick your email app from the share menu. On a computer, a new email opens with the folder of files beside it to attach. The files: <b>Aeries import</b> (Stu Id, Score), <b>Scores</b> (ID, score, points, percent, sections), <b>Question analysis</b> (percent correct and the most common wrong answer per question), and <b>Answers by question</b> (each student's answers). Pick a class first to send one period.</li>
    <li><b>Aeries:</b> Gradebook → Scores by Assignment → <b>Import Scores from File</b>, choose the Aeries import file, map Stu Id and Score, and tick Include Header.</li>
    <li><b>Student result slips</b>: three per page with the ID, score and the questions to look at again. Tick <b>Show the correct answer</b> if you want answers on them.</li></ul>
    <p>If you fix the answer key after scanning, the Assessments tab offers <b>Regrade</b>: no rescanning needed.</p></div>
    <div>${fig('results.png', 'Results: summary numbers, score chart, question analysis, exports and the score table.')}</div></div>`],
  ['g-short', 'Short-answer questions', `
    <p>Make a question type <b>Short answer</b> and choose how many points it's worth. Then in <b>Sheet options</b> pick one:</p>
    <ul><li><b>Fill in the point bubbles before scanning:</b> read each written answer, fill the points bubble on the student's sheet, then scan.</li><li><b>Scan first, then enter points on screen:</b> the sheet says "teacher scored." After scanning, the Review tab lists each student ID with point buttons for each short answer. Scores update as you tap.</li></ul>`],
  ['g-versions', 'A and B versions', `
    <p>In <b>Sheet options</b> choose <b>Versions A and B</b>. Version B has the same questions in a shuffled order (within each section, or across the whole test). Print <b>Alternate A, B</b> so neighbours get different versions.</p>
    <p>The instructor key PDF includes the version B order, so you can rearrange your test document to match. Scans of either version are scored correctly and results always use version A numbering.</p>`],
  ['g-rosters', 'Class rosters', `<p>In <b>Settings → Class rosters</b>, make a roster per period and paste or import its 6-digit student IDs (IDs only). Then a mis-bubbled ID that isn't on any roster goes to Review instead of creating a stray score, and Results can list who hasn't turned in a sheet.</p>`],
  ['g-backup', 'Backups, restore and using two computers', `
    <ul><li>A backup is made every day you use the app and before deleting, clearing, regrading, importing or restoring. The 40 newest are kept in <b>Settings → Backups</b>; click <b>Restore</b> on any of them.</li><li><b>Save a backup file</b> to keep a copy elsewhere, such as a USB drive.</li>
    <li><b>Two computers:</b> in <b>Settings → Sync</b> choose a folder both can reach, such as a Google Drive for desktop folder. Assessments, keys and scores then stay in step.</li></ul>`],
  ['g-account', 'Google account: your assessments on every device', `
    <p>In <b>Settings → Google account</b>, press <b>Sign in with Google</b>. Your assessments, answer keys, templates and settings are saved in a private Sheet Scanner file in your own Google Drive (a hidden app folder only Sheet Scanner can open). Sign in with the same Google account on your computer, phone and tablet and they all show the same assessments. Changes upload a few seconds after you make them.</p>
    <ul><li><b>Not uploaded:</b> scores, bubbled answers and rosters stay on the device that scanned them. Use Results → Email CSV files to move scores.</li>
    <li><b>Deleting</b> an assessment on one device deletes it on the others. If that device had scores for it, a backup is saved first (Settings → Backups).</li>
    <li><b>Windows</b> opens your web browser to sign in and stays signed in. <b>Phones, tablets and the web app</b> may ask you to sign in again after a while; press <b>Sign in again</b> in Settings.</li>
    <li><b>Share a copy</b> (Assessments tab) emails an assessment and its key to a colleague. They press <b>Import shared</b> and pick the file. Their copy gets its own sheet code, so they print their own sheets.</li>
    <li>If a school account says access is blocked by your administrator, ask district IT to allow Sheet Scanner, or use a personal Google account.</li></ul>`],
  ['g-trouble', 'Troubleshooting', `
    <ul><li><b>"Hold the sheet flat and still" keeps showing:</b> make sure all four black corner squares are in the picture and nothing covers them. Move the camera up a little.</li>
    <li><b>Light pencil marks go to Review:</b> raise <b>Mark sensitivity</b> in Settings one step. If erased marks are being counted, lower it.</li>
    <li><b>Camera not found:</b> unplug and replug it, try another USB port, close Zoom/Teams/Camera, and in Windows privacy settings allow camera access for desktop apps (button in Settings → Cameras).</li>
    <li><b>Low resolution warning:</b> choose a better camera in Settings, or move the camera closer so the sheet fills more of the picture.</li>
    <li><b>Wrong assessment:</b> each sheet's QR code identifies its assessment. Old sheets printed before you changed the number of questions must be entered by hand from Review.</li>
    <li><b>Something else:</b> Help → Open log folder, and send app.log to whoever supports you.</li></ul>`]
];
function html() {
  return `<div class="row between" style="margin-bottom:14px"><div><h2>How to use Sheet Scanner</h2><p class="sub" style="margin:0">Everything from a blank assessment to scores in the gradebook.</p></div><button class="btn primary" id="g-qs">Printable quick start (PDF)</button></div>
  <div class="guide"><nav class="toc" aria-label="Guide sections">${S.map(([id, t]) => `<a data-guide="${id}">${t}</a>`).join('')}</nav>
  <div>${S.map(([id, t, body], i) => `<section class="gsec" id="${id}"><h3><span class="num">${i + 1}</span>${t}</h3>${body}</section>`).join('')}</div></div>`;
}
document.addEventListener('click', async e => { if (e.target.id === 'g-qs') { const f = await window.api.savePDF(quickStartDoc(), 'Sheet Scanner quick start.pdf'); } });
function quickStartDoc() {
  const step = (n, t, items) => `<div class="st"><div class="n">${n}</div><div><h3>${t}</h3><ul>${items.map(x => `<li>${x}</li>`).join('')}</ul></div></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Sheet Scanner quick start</title><style>@page{size:letter;margin:0}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1d1819}.pg{width:215.9mm;height:279.4mm;box-sizing:border-box;padding:12mm 14mm;page-break-after:always;position:relative}.pg:last-child{page-break-after:auto}
  .top{background:#9d2235;color:#fff;border-radius:4mm;padding:6mm 8mm;border-bottom:2.2mm solid #c5b358;margin-bottom:6mm}.top h1{margin:0;font-size:22pt}.top p{margin:1.5mm 0 0;font-size:11pt;color:#f7dfe3}
  .st{display:grid;grid-template-columns:12mm 1fr;gap:4mm;margin-bottom:4.2mm;break-inside:avoid}.st .n{width:11mm;height:11mm;border-radius:50%;background:#9d2235;color:#fff;font-weight:700;font-size:14pt;display:grid;place-items:center}.st h3{margin:1mm 0 1mm;font-size:13pt}.st ul{margin:0;padding-left:5mm;font-size:10.5pt;line-height:1.45}
  .box{border:.5mm solid #c5b358;background:#f8f3dc;border-radius:3mm;padding:3.5mm 5mm;font-size:10.5pt;line-height:1.45}.box h3{margin:0 0 1.5mm;font-size:12pt;color:#6f6220}.cols{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
  .k{display:inline-block;border:.3mm solid #999;border-bottom-width:.7mm;border-radius:1mm;padding:0 1.5mm;font-weight:700;font-size:9.5pt}.foot{position:absolute;bottom:8mm;left:14mm;right:14mm;font-size:8.5pt;color:#777;border-top:.3mm solid #ddd;padding-top:2mm}</style></head><body>
  <div class="pg"><div class="top"><h1>Sheet Scanner quick start</h1><p>Keep this page at the document camera. Student IDs only, no names.</p></div>
  ${step(1, 'Make the assessment', ['Assessments → <b>New</b>. Type the title.', 'Type the <b>Number of questions</b> and click <b>Set</b>.', 'Click the right answer on each row, or type the key (e.g. <span class="k">BDACA TFTF</span>) and click <b>Fill key</b>.', 'Optional: sections, points, partial credit, short-answer mode, versions A/B.'])}
  ${step(2, 'Print', ['Check the preview, set <b>Copies</b>, click <b>Print student sheets</b>.', 'Print the <b>Instructor key PDF</b> for yourself only.', 'Fit-to-page and photocopies are fine. Keep all four corner squares on every copy.'])}
  ${step(3, 'Set up the camera', ['Document camera: plug in by USB. The chip at the top right turns green.', 'Pixel phone: USB-C cable → tap the USB notification → <b>Webcam</b> → switch to the back camera.', 'Settings → Cameras → choose your camera.', 'Camera face-down 12–16 in. above the desk. Even light, no shadows.'])}
  ${step(4, 'Scan', ['Scan → <b>Start camera</b>.', 'Slide in one sheet and <b>let go</b>. Follow the message; wait for the green outline and the click.', 'Chirp = scored. Low tone = Review. Double buzz = repeat, not counted.', 'Remove the sheet, slide in the next. Copier PDFs and phone photos: drop them in the box.'])}
  ${step(5, 'Review', ['Look at the picture. Press the letter you see, then <span class="k">Enter</span>.', '<span class="k">Backspace</span> = leave blank. <span class="k">↑</span> <span class="k">↓</span> = move. Type IDs and press <span class="k">Enter</span>.', 'Short answers scored on screen appear at the top of Review.'])}
  ${step(6, 'Results', ['Pick the class to see who is missing.', '<b>Email CSV files</b>: Aeries import, scores, question analysis, answers.', '<b>Result slips</b>: three per page to hand back, IDs only.'])}
  <div class="foot">Sheet Scanner · Indian Springs High School · Help → How to use for the full guide with pictures</div></div>
  <div class="pg"><div class="top"><h1>Getting good scans</h1><p>Most problems come from the camera setup. Check these first.</p></div>
  <div class="cols"><div class="box"><h3>Do</h3><ul><li>Keep all four black corner squares in view.</li><li>Let go of the sheet and wait for the beep.</li><li>Light from above; turn on the room lights.</li><li>Dark pencil or any pen colour. Fill each bubble completely.</li><li>Erase changes cleanly.</li><li>Use a phone stand so the camera doesn't move.</li></ul></div>
  <div class="box"><h3>Avoid</h3><ul><li>Moving the sheet while it reads (blurry pictures).</li><li>A shadow of the phone or your hand across the sheet.</li><li>Glare spots from a window or lamp.</li><li>Checkmarks, X's or dots instead of filled bubbles.</li><li>Writing near the corner squares or folding the sheet.</li><li>Names on the sheet (IDs only).</li></ul></div></div>
  <div class="box" style="margin-top:5mm"><h3>When something goes wrong</h3><ul>
  <li><b>"Hold the sheet flat and still"</b>: corner squares hidden or the sheet moved. Move the camera up a little.</li>
  <li><b>Light marks keep going to Review</b>: Settings → Reading → raise <b>Mark sensitivity</b> one step.</li>
  <li><b>Erased marks counted</b>: lower Mark sensitivity one step.</li>
  <li><b>Camera not found</b>: replug it, close Zoom/Teams/Camera, then Settings → Cameras → <b>Check again</b>.</li>
  <li><b>Wrong key</b>: fix it in Assessments, then click <b>Regrade</b>. No rescanning.</li>
  <li><b>Lost something?</b> Settings → Backups → <b>Restore</b>. A backup is made every day.</li></ul></div>
  <div class="box" style="margin-top:5mm"><h3>Keyboard in Review</h3><p style="margin:0"><span class="k">A</span>–<span class="k">J</span>, <span class="k">T</span>/<span class="k">F</span> or <span class="k">0</span>–<span class="k">9</span> pick · <span class="k">Enter</span> confirm · <span class="k">Backspace</span> leave blank · <span class="k">↑</span> <span class="k">↓</span> move between questions</p></div>
  <div class="foot">Sheet Scanner · Scores are saved by student ID only, on this computer</div></div></body></html>`;
}
window.GUIDE = { html, quickStartDoc };
})();
