// JAVIS Frontend Logic

document.addEventListener('DOMContentLoaded', () => {
  // --- UI Elements ---
  const chatLog = document.getElementById('chat-log');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const coreTrigger = document.getElementById('core-trigger');
  const assistantStatus = document.getElementById('assistant-status');
  const continuousListenToggle = document.getElementById('continuous-listen-toggle');
  const remindersList = document.getElementById('reminders-list');
  const notesList = document.getElementById('notes-list');
  const pdfUpload = document.getElementById('pdfUpload');
  const geminiKeyInput = document.getElementById('gemini-key');
  const saveKeyBtn = document.getElementById('save-key-btn');
  const voiceSelect = document.getElementById('voice-select');
  const voicePitch = document.getElementById('voice-pitch');
  const pitchVal = document.getElementById('pitch-val');
  const voiceRate = document.getElementById('voice-rate');
  const rateVal = document.getElementById('rate-val');
  const soundTestBtn = document.getElementById('sound-test-btn');
  const noteModal = document.getElementById('note-modal');
  const noteModalTitle = document.getElementById('note-modal-title');
  const noteModalContent = document.getElementById('note-modal-content');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const corePanel = document.querySelector('.core-panel');

  // --- State Variables ---
  let isListening = false;
  let isSpeaking = false;
  let isThinking = false;
  let continuousListen = false;
  let chatHistory = [];
  let reminders = [];
  let synthVoices = [];
  let waitingForCommand = false;

  // --- Constants ---
  const WAKE_WORDS = ['hey kavi', 'kavi ai', 'kavi', 'hey javis', 'javis', 'jarvis', 'hey jarvis'];

  // --- Initialize Clock & Date ---
  function updateClock() {
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0]; // HH:MM:SS
    const dateStr = now.toLocaleDateString('en-US', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '.');
    document.getElementById('hud-time').innerText = timeStr;
    document.getElementById('hud-date').innerText = dateStr;
  }
  setInterval(updateClock, 1000);
  updateClock();

  // --- Load API Key & Settings ---
  let apiKey = localStorage.getItem('gemini_api_key') || '';
  if (apiKey) {
    geminiKeyInput.value = '•'.repeat(20);
  }

  saveKeyBtn.addEventListener('click', () => {
    const key = geminiKeyInput.value.trim();
    if (key && !key.startsWith('•')) {
      localStorage.setItem('gemini_api_key', key);
      apiKey = key;
      addSystemMessage('API Key updated successfully.');
      speak("API Key configured.");
    } else if (!key) {
      localStorage.removeItem('gemini_api_key');
      apiKey = '';
      addSystemMessage('API Key removed.');
    }
  });

  // --- Load Notes & Reminders from localStorage ---
  loadNotes();
  loadReminders();

  // --- Speech Recognition Setup ---
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = false; // restart manually to handle continuous listen robustly
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      isListening = true;
      if (!continuousListen) {
        setHUDState('listening');
      }
    };

    recognition.onresult = async (event) => {
      const transcript = event.results[0][0].transcript.trim();
      const lowerTranscript = transcript.toLowerCase();
      console.log('Recognized speech:', transcript);

      if (continuousListen) {
        // Continuous Wake Word Mode
        let wakeWordMatched = false;
        let commandText = '';

        for (const word of WAKE_WORDS) {
          const index = lowerTranscript.indexOf(word);
          if (index !== -1) {
            wakeWordMatched = true;
            commandText = transcript.substring(index + word.length).trim();
            break;
          }
        }

        if (wakeWordMatched) {
          console.log(`Wake word detected. Command: "${commandText}"`);
          playChime();

          if (commandText) {
            addUserMessage(commandText);
            await processCommand(commandText);
          } else {
            waitingForCommand = true;
            setHUDState('listening');
            speak("Yes, I am here. How can I assist you?");
          }
        }
        else if (waitingForCommand) {
          waitingForCommand = false;

          addUserMessage(transcript);
          await processCommand(transcript);
        }
      } else {
        // Manual Push-To-Talk Mode
        addUserMessage(transcript);
        await processCommand(transcript);
      }
    };

    recognition.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      if (!continuousListen) {
        setHUDState('idle');
        addSystemMessage(`RECOGNITION_ERR: ${event.error}`);
      }
    };

    recognition.onend = () => {
      isListening = false;

      if (continuousListen && !isSpeaking) {
        setTimeout(() => {
          if (continuousListen && !isSpeaking) {
            try {
              recognition.start();
            } catch (e) {
              console.error(e);
            }
          }
        }, 1000);
      } else if (!continuousListen) {
        setHUDState('idle');
      }
    };
  } else {
    addSystemMessage('Speech Recognition not supported in this browser.');
    console.warn('Speech Recognition not supported.');
  }

  // --- Continuous Listening Toggle ---
  continuousListenToggle.addEventListener('change', (e) => {
    continuousListen = e.target.checked;
    if (continuousListen) {
      addSystemMessage('Voice Activation Mode active: Listening for wake words...');
      speak("Voice activation mode enabled.");
      if (recognition && !isListening) {
        recognition.start();
      }
    } else {
      addSystemMessage('Voice Activation Mode deactivated.');
      speak("Voice activation mode disabled.");
      if (recognition && isListening) {
        recognition.stop();
      }
    }
  });

  // --- Speech Synthesis Setup ---
  const synth = window.speechSynthesis;

  function populateVoices() {
    if (!synth) return;
    synthVoices = synth.getVoices();
    voiceSelect.innerHTML = '<option value="">Default System Voice</option>';
    synthVoices.forEach((voice, index) => {
      const option = document.createElement('option');
      option.value = index;
      option.textContent = `${voice.name} (${voice.lang})`;
      voiceSelect.appendChild(option);
    });
  }

  if (synth) {
    if (synth.onvoiceschanged !== undefined) {
      synth.onvoiceschanged = populateVoices;
    }
    populateVoices();
  }

  // Sliders UI sync
  voicePitch.addEventListener('input', (e) => {
    pitchVal.innerText = parseFloat(e.target.value).toFixed(1);
  });
  voiceRate.addEventListener('input', (e) => {
    rateVal.innerText = parseFloat(e.target.value).toFixed(1);
  });

  // Speak function
  function speak(text) {
    if (!synth) return;

    if (synth.speaking) {
      synth.cancel();
    }

    // JAVIS pesumbothu mic stop
    if (recognition && isListening) {
      try {
        recognition.stop();
      } catch (e) { }
    }

    const utterance = new SpeechSynthesisUtterance(text);

    const selectedVoiceIndex = voiceSelect.value;
    if (selectedVoiceIndex !== '' && synthVoices[selectedVoiceIndex]) {
      utterance.voice = synthVoices[selectedVoiceIndex];
    }

    utterance.pitch = parseFloat(voicePitch.value) || 1.0;
    utterance.rate = parseFloat(voiceRate.value) || 1.0;

    utterance.onstart = () => {
      isSpeaking = true;
      setHUDState('speaking');
    };

    utterance.onend = () => {
      isSpeaking = false;
      setHUDState('idle');

      // JAVIS pesi mudinja apram mic restart
      if (continuousListen && recognition) {
        setTimeout(() => {
          try {
            recognition.start();
          } catch (e) { }
        }, 500);
      }
    };

    utterance.onerror = (e) => {
      console.error('Speech synthesis error:', e);
      isSpeaking = false;
      setHUDState('idle');
    };

    synth.speak(utterance);
  }

  // --- Sound Diagnostics ---
  soundTestBtn.addEventListener('click', () => {
    playChime();
    setTimeout(() => {
      speak("JAVIS audio subsystems operational. Speech synthesis online.");
    }, 400);
  });

  // --- Interface Core Button (Pulse Core) ---
  coreTrigger.addEventListener('click', () => {
    if (!recognition) {
      addSystemMessage('Speech Recognition engine offline.');
      return;
    }

    if (isListening) {
      recognition.stop();
      if (continuousListen) {
        continuousListenToggle.checked = false;
        continuousListen = false;
        addSystemMessage('Continuous listening disabled.');
      }
    } else {
      if (synth.speaking) {
        synth.cancel();
      }
      playChime();
      setTimeout(() => {
        try {
          recognition.start();
        } catch (err) {
          console.error(err);
        }
      }, 300);
    }
  });

  // --- Manual Text Input ---
  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = chatInput.value.trim();
    if (!query) return;

    chatInput.value = '';
    addUserMessage(query);
    await processCommand(query);
  });

  // --- PDF Uploader Handler ---
  pdfUpload.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    addSystemMessage(`Uploading and parsing PDF: ${file.name}...`);
    setHUDState('thinking');

    const formData = new FormData();
    formData.append('pdf', file);

    try {
      const response = await fetch('/api/upload-pdf', {
        method: 'POST',
        body: formData
      });
      const data = await response.json();

      if (data.success) {
        addSystemMessage('PDF context successfully ingested.');
        // Add PDF content to history so JAVIS knows about it
        chatHistory.push({
          role: 'user',
          parts: [{ text: `Here is the contents of the uploaded PDF "${file.name}":\n\n${data.text}` }]
        });
        setHUDState('idle');
        speak(`PDF uploaded. I have analyzed the text of ${file.name}. Ask me any questions about it.`);
      } else {
        addSystemMessage(`PDF Upload error: ${data.error}`);
        setHUDState('idle');
        speak("I encountered an error reading the PDF file.");
      }
    } catch (err) {
      console.error(err);
      addSystemMessage(`Network error processing PDF.`);
      setHUDState('idle');
    }
    // Reset file input
    pdfUpload.value = '';
  });

  // --- Core Command Processor ---
  async function processCommand(query) {
    const lowerQuery = query.toLowerCase();

    // 1. Time / Date Local Commands
    if (lowerQuery.includes('time') && (lowerQuery.includes('what') || lowerQuery.includes('tell') || lowerQuery.includes('current'))) {
      const timeText = `The current time is ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
      addAssistantMessage(timeText);
      speak(timeText);
      return;
    }

    if (lowerQuery.includes('date') && (lowerQuery.includes('what') || lowerQuery.includes('tell') || lowerQuery.includes('today') || lowerQuery.includes('current'))) {
      const dateText = `Today's date is ${new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.`;
      addAssistantMessage(dateText);
      speak(dateText);
      return;
    }

    // 2. Note Creation Command
    // Matches "create note [content]" or "save note [content]" or "write note [content]"
    const noteMatch = query.match(/^(?:create|save|write)\s+note\s+(.+)$/i);
    if (noteMatch) {
      const content = noteMatch[1];
      const title = content.substring(0, 20) + (content.length > 20 ? '...' : '');
      await createNote(title, content);
      return;
    }

    // 3. Reminder Setting Command
    // Matches: "set reminder to [text] in [digits] [seconds/minutes/hours]"
    // Or: "set reminder in [digits] [seconds/minutes/hours] to [text]"
    // Or: "set reminder for [digits] [seconds/minutes/hours] to [text]"
    let text, amount, unit;

    const remMatch1 = query.match(/set\s+reminder\s+to\s+(.+?)\s+in\s+(\d+)\s+(second|minute|hour)s?/i);
    const remMatch2 = query.match(/set\s+reminder\s+(?:in|for)\s+(\d+)\s+(second|minute|hour)s?\s+to\s+(.+)/i);

    if (remMatch1) {
      text = remMatch1[1];
      amount = parseInt(remMatch1[2]);
      unit = remMatch1[3];
    } else if (remMatch2) {
      amount = parseInt(remMatch2[1]);
      unit = remMatch2[2];
      text = remMatch2[3];
    }

    if (text && amount && unit) {
      setReminder(text, amount, unit);
      return;
    }

    // 4. File Reading Command
    // Matches "read file [filepath]" or "open file [filepath]"
    const fileMatch = query.match(/^(?:read|open|show)\s+file\s+(.+)$/i);
    if (fileMatch) {
      const filepath = fileMatch[1].trim();
      await readWorkspaceFile(filepath);
      return;
    }

    // 5. System Execution Commands (Chrome, VS Code, Search, etc.)
    let action = '';
    let searchQuery = '';

    if (lowerQuery.startsWith('open chrome')) {
      action = 'open_chrome';
    } else if (lowerQuery.startsWith('open vs code') || lowerQuery.startsWith('open vscode') || lowerQuery.startsWith('open code')) {
      action = 'open_vscode';
    } else if (lowerQuery.startsWith('open file explorer') || lowerQuery.startsWith('open explorer')) {
      action = 'open_explorer';
    } else if (lowerQuery.startsWith('search google') || lowerQuery.startsWith('search on google')) {
      action = 'search_google';
      searchQuery = query.replace(/search (?:on )?google\s*/i, '').trim();
    } else if (lowerQuery.startsWith('search youtube') || lowerQuery.startsWith('search on youtube')) {
      action = 'search_youtube';
      searchQuery = query.replace(/search (?:on )?youtube\s*/i, '').trim();
    }

    if (action) {
      await executeLocalCommand(action, searchQuery);
      return;
    }

    // 6. Default Fallback: Gemini Chat Completion
    await getAIResponse(query);
  }

  // --- Local Commands Executor ---
  async function executeLocalCommand(action, query = '') {
    addSystemMessage(`EXEC_CMD: Triggering action "${action}"...`);
    setHUDState('thinking');

    try {
      const response = await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, query })
      });
      const data = await response.json();

      setHUDState('idle');
      if (data.success) {
        addAssistantMessage(data.message);
        speak(data.message);
      } else {
        addSystemMessage(`EXEC_ERR: ${data.error}`);
        speak("Command failed to execute on local system.");
      }
    } catch (err) {
      console.error(err);
      setHUDState('idle');
      addSystemMessage('Network error triggering local command.');
    }
  }

  // --- Workspace File Reader ---
  async function readWorkspaceFile(filepath) {
    addSystemMessage(`SYS_FS: Requesting read for "${filepath}"...`);
    setHUDState('thinking');

    try {
      const response = await fetch('/api/read-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filepath })
      });
      const data = await response.json();

      setHUDState('idle');
      if (data.content) {
        addSystemMessage(`SYS_FS: Read complete (${data.content.length} bytes).`);
        // Put content into chat input or a note
        const noteTitle = `File: ${filepath.split(/[\/\\]/).pop()}`;
        await createNote(noteTitle, data.content);
        speak(`I have read the file ${filepath} and saved it as a note for your inspection.`);
      } else {
        addSystemMessage(`FS_ERR: ${data.error}`);
        speak(`Failed to read file: ${data.error}`);
      }
    } catch (err) {
      console.error(err);
      setHUDState('idle');
      addSystemMessage('Network error accessing file system.');
    }
  }

  // --- AI Model Response Proxy ---
  async function getAIResponse(message) {
    setHUDState('thinking');
    addSystemMessage('SYS_AI: Communicating with neural core...');

    // Save to history
    chatHistory.push({
      role: 'user',
      parts: [{ text: message }]
    });

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          history: chatHistory,
          apiKey: apiKey
        })
      });
      const data = await response.json();

      setHUDState('idle');
      if (data.success) {
        const reply = data.response;
        addAssistantMessage(reply);

        // Save reply to history
        chatHistory.push({
          role: 'model',
          parts: [{ text: reply }]
        });

        // Strip markdown code blocks for speech
        const speechText = reply.replace(/```[\s\S]*?```/g, '[code block omitted]').trim();
        speak(speechText);
      } else {
        addSystemMessage(`AI_ERR: ${data.error}`);
        speak(data.error || "I was unable to retrieve a response from the AI core.");
      }
    } catch (err) {
      console.error(err);
      setHUDState('idle');
      addSystemMessage('AI_ERR: Connection failed.');
      speak("Connection to AI services interrupted.");
    }
  }

  // --- Reminders Functionality ---
  function setReminder(text, amount, unit) {
    let multiplier = 1000;
    if (unit === 'minute') multiplier = 60 * 1000;
    if (unit === 'hour') multiplier = 60 * 60 * 1000;

    const delayMs = amount * multiplier;
    const triggerTime = Date.now() + delayMs;
    const timeString = new Date(triggerTime).toLocaleTimeString();

    const reminder = {
      id: Date.now(),
      text,
      triggerTime,
      triggered: false
    };

    reminders.push(reminder);
    saveReminders();
    renderReminders();

    // Set timeout trigger
    setTimeout(() => {
      triggerReminder(reminder.id);
    }, delayMs);

    const confirmation = `I have set a reminder to ${text} in ${amount} ${unit}${amount > 1 ? 's' : ''}, at ${timeString}.`;
    addAssistantMessage(confirmation);
    speak(confirmation);
  }

  function triggerReminder(id) {
    const idx = reminders.findIndex(r => r.id === id);
    if (idx !== -1 && !reminders[idx].triggered) {
      reminders[idx].triggered = true;
      saveReminders();
      renderReminders();

      const alertText = `Reminder alert! You scheduled a reminder to: ${reminders[idx].text}`;
      addSystemMessage(`REMINDER_ALERT: ${reminders[idx].text}`);
      speak(alertText);

      // Flash HUD
      flashHUD('red');
    }
  }

  function renderReminders() {
    remindersList.innerHTML = '';
    const activeReminders = reminders.filter(r => !r.triggered);

    if (activeReminders.length === 0) {
      remindersList.innerHTML = '<div class="no-data">No active reminders scheduled.</div>';
      return;
    }

    activeReminders.forEach(reminder => {
      const item = document.createElement('div');
      item.className = 'reminder-item';

      const timeRemaining = Math.max(0, Math.round((reminder.triggerTime - Date.now()) / 1000));
      const formattedTime = new Date(reminder.triggerTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      item.innerHTML = `
        <div class="reminder-content">
          <span class="reminder-title">${reminder.text}</span>
          <span class="reminder-sub">[Expires at ${formattedTime}]</span>
        </div>
        <button class="mini-btn delete-reminder" data-id="${reminder.id}">&times;</button>
      `;

      remindersList.appendChild(item);
    });

    // Attach delete listeners
    document.querySelectorAll('.delete-reminder').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = parseInt(e.target.dataset.id);
        reminders = reminders.filter(r => r.id !== id);
        saveReminders();
        renderReminders();
        speak("Reminder cancelled.");
      });
    });
  }

  function loadReminders() {
    try {
      const saved = localStorage.getItem('javis_reminders');
      if (saved) {
        reminders = JSON.parse(saved);
        // Reschedule outstanding reminders
        const now = Date.now();
        reminders.forEach(reminder => {
          if (!reminder.triggered && reminder.triggerTime > now) {
            setTimeout(() => {
              triggerReminder(reminder.id);
            }, reminder.triggerTime - now);
          } else if (!reminder.triggered && reminder.triggerTime <= now) {
            // Trigger immediately if missed during downtime
            reminder.triggered = true;
          }
        });
        saveReminders();
      }
    } catch (e) {
      console.error('Failed to load reminders:', e);
    }
    renderReminders();
  }

  function saveReminders() {
    localStorage.setItem('javis_reminders', JSON.stringify(reminders));
  }

  // --- Notes Functionality ---
  async function loadNotes() {
    try {
      const response = await fetch('/api/notes');
      const data = await response.json();
      renderNotes(data.notes || []);
    } catch (e) {
      console.error('Error fetching notes from server:', e);
      notesList.innerHTML = '<div class="no-data">Failed to load server notes.</div>';
    }
  }

  async function createNote(title, content) {
    addSystemMessage(`SYS_DB: Saving note "${title}"...`);
    try {
      const response = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content })
      });
      const data = await response.json();
      if (data.success) {
        addSystemMessage(`SYS_DB: Note "${title}" saved.`);
        await loadNotes();
        speak(`Note saved under title ${title}`);
      } else {
        addSystemMessage(`DB_ERR: Failed to save note.`);
      }
    } catch (e) {
      console.error(e);
      addSystemMessage('Network error saving note.');
    }
  }

  function renderNotes(notes) {
    notesList.innerHTML = '';
    if (notes.length === 0) {
      notesList.innerHTML = '<div class="no-data">No notes found.</div>';
      return;
    }

    notes.forEach(note => {
      const item = document.createElement('div');
      item.className = 'note-item';

      const snippet = note.content.length > 50 ? note.content.substring(0, 47) + '...' : note.content;
      const formattedDate = new Date(note.updatedAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

      item.innerHTML = `
        <div class="note-summary">
          <span class="note-title">${note.title}</span>
          <p class="note-snippet">${snippet}</p>
          <span class="note-date">${formattedDate}</span>
        </div>
      `;

      item.addEventListener('click', () => {
        openNoteModal(note.title, note.content);
      });

      notesList.appendChild(item);
    });
  }

  function openNoteModal(title, content) {
    noteModalTitle.innerText = title;
    noteModalContent.innerText = content;
    noteModal.classList.add('active');
  }

  closeModalBtn.addEventListener('click', () => {
    noteModal.classList.remove('active');
  });

  window.addEventListener('click', (e) => {
    if (e.target === noteModal) {
      noteModal.classList.remove('active');
    }
  });

  // --- HUD State Management ---
  function setHUDState(state) {
    if (!corePanel || !assistantStatus) return;

    corePanel.classList.remove('listening', 'thinking', 'speaking');
    assistantStatus.classList.remove('idle', 'listening', 'thinking', 'speaking');

    if (state !== 'idle') {
      corePanel.classList.add(state);
      assistantStatus.classList.add(state);
      assistantStatus.innerText = state.toUpperCase();
    } else {
      assistantStatus.classList.add('idle');
      assistantStatus.innerText = 'IDLE';
    }
  }

  function flashHUD(color) {
    const originalBorder = corePanel.style.borderColor;
    const flashColor = color === 'red' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(0, 255, 136, 0.8)';

    corePanel.style.borderColor = flashColor;
    corePanel.style.boxShadow = `0 0 40px ${flashColor}`;

    setTimeout(() => {
      corePanel.style.borderColor = originalBorder;
      corePanel.style.boxShadow = '';
    }, 1500);
  }

  // --- Helper Chat Logging functions ---
  function addUserMessage(text) {
    const timeStr = new Date().toTimeString().split(' ')[0];
    const msg = document.createElement('div');
    msg.className = 'message user-msg';
    msg.innerHTML = `<span class="msg-timestamp">[${timeStr}]</span> <span class="msg-sender">USER:</span> ${escapeHtml(text)}`;
    chatLog.appendChild(msg);
    scrollToBottom();
  }

  function addAssistantMessage(text) {
    const timeStr = new Date().toTimeString().split(' ')[0];
    const msg = document.createElement('div');
    msg.className = 'message assistant-msg';
    // Format basic code snippets
    const formatted = formatMessageMarkdown(text);
    msg.innerHTML = `<span class="msg-timestamp">[${timeStr}]</span> <span class="msg-sender">JAVIS:</span> ${formatted}`;
    chatLog.appendChild(msg);
    scrollToBottom();
  }

  function addSystemMessage(text) {
    const timeStr = new Date().toTimeString().split(' ')[0];
    const msg = document.createElement('div');
    msg.className = 'message system-msg';
    msg.innerHTML = `<span class="msg-timestamp">[${timeStr}]</span> <span class="msg-sender">SYS_LOG:</span> ${escapeHtml(text)}`;
    chatLog.appendChild(msg);
    scrollToBottom();
  }

  function scrollToBottom() {
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.innerText = text;
    return div.innerHTML;
  }

  function formatMessageMarkdown(text) {
    // Very simple formatting helper for bolding and code blocks
    let html = escapeHtml(text);
    // Replace code blocks
    html = html.replace(/```(javascript|python|html|css|json|bash)?([\s\S]*?)```/g, '<pre><code>$2</code></pre>');
    // Replace inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    // Replace linebreaks
    html = html.replace(/\n/g, '<br>');
    return html;
  }

  function playChime() {
    if (!window.AudioContext && !window.webkitAudioContext) return;
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

      // Chime plays two soft synth notes
      const playNote = (freq, time, duration) => {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, time);

        gainNode.gain.setValueAtTime(0, time);
        gainNode.gain.linearRampToValueAtTime(0.12, time + 0.05);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, time + duration);

        osc.start(time);
        osc.stop(time + duration);
      };

      const now = audioCtx.currentTime;
      playNote(659.25, now, 0.4); // E5
      playNote(880.00, now + 0.1, 0.5); // A5
    } catch (e) {
      console.warn('AudioContext fail:', e);
    }
  }

  // Say initial greeting on connection
  setTimeout(() => {
    addSystemMessage('SYS_INIT: Connection established. JAVIS Ready.');
    speak("Hello! I am JAVIS. How can I assist you today?");
  }, 1000);
});
