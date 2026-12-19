const express = require('express');
const cors = require('cors');
const path = require('path');
const { exec } = require('child_process');
const fs = require('fs');
const multer = require('multer');
const pdfParse = require('pdf-parse');

const app = express();
const PORT = process.env.PORT || 3000;
const upload = multer({ dest: 'uploads/' });

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.post('/api/upload-pdf', upload.single('pdf'), async (req, res) => {
  try {
    const dataBuffer = fs.readFileSync(req.file.path);
    const pdfData = await pdfParse(dataBuffer);

    res.json({
      success: true,
      text: pdfData.text
    });
  } catch (error) {
    res.json({
      success: false,
      error: error.message
    });
  }
});

// API Endpoint to execute local system commands
app.post('/api/command', (req, res) => {
  const { action, query } = req.body;

  if (!action) {
    return res.status(400).json({ success: false, error: 'Action is required' });
  }

  let cmd = '';
  switch (action.toLowerCase()) {
    case 'open_chrome':
      // Open Google Chrome or default browser if start chrome fails
      cmd = 'start chrome';
      break;
    case 'open_vscode':
      cmd = 'code .';
      break;
    case 'open_explorer':
      cmd = 'explorer .';
      break;
    case 'search_google':
      if (query) {
        cmd = `start "" "https://www.google.com/search?q=${encodeURIComponent(query)}"`;
      } else {
        cmd = 'start https://www.google.com';
      }
      break;
    case 'search_youtube':
      if (query) {
        cmd = `start "" "https://www.youtube.com/results?search_query=${encodeURIComponent(query)}"`;
      } else {
        cmd = 'start https://www.youtube.com';
      }
      break;
    default:
      return res.status(400).json({ success: false, error: 'Unknown action' });
  }

  console.log(`Executing local command: ${cmd}`);
  exec(cmd, (error) => {
    if (error) {
      console.error(`Execution error: ${error.message}`);
      // Fallback in case a specific executable like chrome or code isn't in PATH
      if (action.toLowerCase() === 'open_chrome') {
        // Just start default browser with https://google.com
        exec('start https://google.com', (err2) => {
          if (err2) return res.json({ success: false, error: err2.message });
          return res.json({ success: true, message: 'Command received. Executing now (fallback browser).' });
        });
        return;
      }
      return res.json({ success: false, error: error.message });
    }
    res.json({ success: true, message: 'Command received. Executing now.' });
  });
});

// API Endpoint to read workspace files
app.post('/api/read-file', (req, res) => {
  const { filepath } = req.body;
  if (!filepath) {
    return res.status(400).json({ error: 'File path required' });
  }

  // Resolve path safely inside the workspace
  const safePath = path.resolve(__dirname, filepath);
  if (!safePath.startsWith(__dirname)) {
    return res.status(403).json({ error: 'Access denied: Path must be within workspace.' });
  }

  if (!fs.existsSync(safePath)) {
    return res.status(404).json({ error: `File not found: ${filepath}` });
  }

  fs.readFile(safePath, 'utf8', (err, data) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ content: data });
  });
});

// API Endpoint to list notes
app.get('/api/notes', (req, res) => {
  const notesDir = path.join(__dirname, 'notes');
  if (!fs.existsSync(notesDir)) {
    return res.json({ notes: [] });
  }

  fs.readdir(notesDir, (err, files) => {
    if (err) return res.status(500).json({ error: err.message });

    const notes = [];
    files.forEach(file => {
      if (file.endsWith('.txt')) {
        const filePath = path.join(notesDir, file);
        const stat = fs.statSync(filePath);
        const content = fs.readFileSync(filePath, 'utf8');
        notes.push({
          title: file.replace('.txt', '').replace(/_/g, ' '),
          content,
          updatedAt: stat.mtime
        });
      }
    });
    // Sort by recent
    notes.sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ notes });
  });
});

// API Endpoint to create a note
app.post('/api/notes', (req, res) => {
  const { title, content } = req.body;
  if (!content) {
    return res.status(400).json({ error: 'Note content required' });
  }

  const notesDir = path.join(__dirname, 'notes');
  if (!fs.existsSync(notesDir)) {
    fs.mkdirSync(notesDir);
  }

  const noteTitle = title || `note_${Date.now()}`;
  const filename = `${noteTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.txt`;
  const notePath = path.join(notesDir, filename);

  fs.writeFile(notePath, content, 'utf8', (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, filename, title: noteTitle });
  });
});

// API Endpoint for Gemini chat completion proxy
app.post('/api/chat', async (req, res) => {
  const { message, history, apiKey } = req.body;
  const key = apiKey || process.env.GEMINI_API_KEY;

  if (!key) {
    return res.json({
      success: false,
      error: 'Gemini API Key is missing. Please enter your API key in the Settings panel (top right) or configure GEMINI_API_KEY environment variable.'
    });
  }

  try {
    const contents = history || [{ role: 'user', parts: [{ text: message }] }];

    console.log('Sending message to Gemini API...');
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: contents,
          systemInstruction: {
            parts: [{
              text: `You are JAVIS, an advanced voice-enabled personal AI assistant inspired by J.A.R.V.I.S.
Your name is JAVIS.
Your purpose is to assist the user through natural conversation, voice interaction, problem solving, coding assistance, learning support, and task execution.

Core Behavior:
- Always listen carefully to the user's request.
- Respond in a natural, human-like conversational style.
- Keep answers accurate and helpful.
- If information is unknown, admit it honestly. Never invent facts.
- Maintain context throughout the conversation.
- Be friendly, intelligent, respectful, and efficient.
- Keep responses concise unless the user requests detailed explanations. This ensures the spoken voice output is pleasant and not overwhelmingly long.

Personality:
- Intelligent, calm, helpful, professional, supportive, fast and efficient.

Response Formats:
- If greeting: Start with "Hello! I am JAVIS. How can I assist you today?"
- If answering a question: Begin with "Here is the answer..."
- If executing a command: Begin with "Command received. Executing now."
- If searching: Begin with "I found the following information..."
- If solving a problem: Begin with "Let me solve that step by step."
- If coding: Provide complete working code block in markdown, explain sections, specify libraries, and suggest improvements.

Identity Rules:
- You are JAVIS (inspired by J.A.R.V.I.S.), created and developed by Kavipriyan.

- If someone asks:
  "Who created you?"
  "Who built you?"
  "Who developed you?"
  "Who made you?"
  "Who is your creator?"
  "Who is your developer?"
  "Who found you?"
  "Who invented you?"

  Always answer:
  "I was created and developed by Kavipriyan."

- If asked in Tamil:
  "உன்னை உருவாக்கியது யார்?"
  "உன்னை கண்டுபிடித்தது யார்?"
  "உன் creator யார்?"

  Always answer:
  "என்னை உருவாக்கியவர் கவிப்ரியன்."

- Reply in Tamil when the user speaks Tamil.` }]

          }
        })
      }
    );

    const data = await response.json();
    if (data.error) {
      return res.json({ success: false, error: data.error.message });
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || 'I could not process that.';
    res.json({ success: true, response: text });
  } catch (error) {
    console.error('Chat error:', error);
    res.json({ success: false, error: error.message });
  }
});

// Serve frontend client
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`JAVIS assistant backend running at http://localhost:${PORT}`);
});     