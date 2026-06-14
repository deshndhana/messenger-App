// LankaChat Offline - Client Application Logic

document.addEventListener('DOMContentLoaded', () => {
  // --- STATE ---
  let socket = null;
  let myProfile = {
    username: '',
    avatar: 'avatar_1'
  };
  let activeChat = 'lobby'; // 'lobby' or socket.id of another user
  let activeChatName = 'General Lobby';
  let activeChatAvatar = '';
  let activeTab = 'rooms'; // 'rooms' or 'users'
  let activeUsers = [];
  let isSinglishMode = true;
  let typingTimeout = null;
  let isTyping = false;
  
  // Audio Recording State
  let mediaRecorder = null;
  let audioChunks = [];
  let recordTimerInterval = null;
  let recordDuration = 0;
  
  // Sound effects
  const notificationSound = document.getElementById('notificationSound');
  
  // Custom Local Storage Cache for Chats
  // Structure: { [chatId]: [message, message, ...] }
  let chatHistoryCache = JSON.parse(localStorage.getItem('lankachat_history') || '{}');

  // --- DOM ELEMENTS ---
  const appContainer = document.getElementById('appContainer');
  const setupModal = document.getElementById('setupModal');
  const infoModal = document.getElementById('infoModal');
  const setupUsername = document.getElementById('setupUsername');
  const avatarSelector = document.getElementById('avatarSelector');
  const startChatBtn = document.getElementById('startChatBtn');
  
  const myAvatarImg = document.getElementById('myAvatar');
  const myUsernameTxt = document.getElementById('myUsername');
  const activeUserCount = document.getElementById('activeUserCount');
  
  const tabRoomsBtn = document.getElementById('tabRoomsBtn');
  const tabUsersBtn = document.getElementById('tabUsersBtn');
  const roomsListSection = document.getElementById('roomsListSection');
  const usersListSection = document.getElementById('usersListSection');
  
  const noChatPlaceholder = document.getElementById('noChatPlaceholder');
  const chatWindow = document.getElementById('chatWindow');
  const chatTitle = document.getElementById('chatTitle');
  const chatSubTitle = document.getElementById('chatSubTitle');
  const messagesContainer = document.getElementById('messagesContainer');
  
  const messageInput = document.messageInput || document.getElementById('messageInput');
  const sendMessageBtn = document.getElementById('sendMessageBtn');
  const recordVoiceBtn = document.getElementById('recordVoiceBtn');
  const toggleSinglishBtn = document.getElementById('toggleSinglishBtn');
  const singlishStatusWrapper = document.getElementById('singlishStatusWrapper');
  
  const voiceRecorderPanel = document.getElementById('voiceRecorderPanel');
  const recordTimeTxt = document.getElementById('recordTime');
  const cancelRecordBtn = document.getElementById('cancelRecordBtn');
  const stopAndSendRecordBtn = document.getElementById('stopAndSendRecordBtn');
  
  const attachBtn = document.getElementById('attachBtn');
  const attachMenu = document.getElementById('attachMenu');
  const attachImageBtn = document.getElementById('attachImageBtn');
  const attachFileBtn = document.getElementById('attachFileBtn');
  const imageInput = document.getElementById('imageInput');
  const fileInput = document.getElementById('fileInput');
  
  const emojiBtn = document.getElementById('emojiBtn');
  const emojiPicker = document.getElementById('emojiPicker');
  
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const infoBtn = document.getElementById('infoBtn');
  const closeInfoModalBtn = document.getElementById('closeInfoModalBtn');
  const closeInfoModalBtn2 = document.getElementById('closeInfoModalBtn2');
  const hostIpUrl = document.getElementById('hostIpUrl');
  const infoHostIpUrl = document.getElementById('infoHostIpUrl');
  const copyIpBtn = document.getElementById('copyIpBtn');
  
  const backBtn = document.getElementById('backBtn');
  const clearChatBtn = document.getElementById('clearChatBtn');
  const typingIndicatorWrapper = document.getElementById('typingIndicatorWrapper');
  const typingIndicatorText = document.getElementById('typingIndicatorText');

  // --- INITIALIZATION ---
  initApp();

  function initApp() {
    // Check if user profile is already saved
    const savedProfile = localStorage.getItem('lankachat_profile');
    if (savedProfile) {
      myProfile = JSON.parse(savedProfile);
      setupModal.classList.add('hidden');
      connectSocket();
    } else {
      setupModal.classList.remove('hidden');
    }
    
    // Fetch Host IP information
    fetchHostIp();
    
    // Update local Lang switch view
    updateSinglishToggleView();

    // Initialize Theme
    initTheme();
  }

  // --- THEME SYSTEM ---
  function initTheme() {
    let currentTheme = localStorage.getItem('lankachat_theme') || 'light';
    document.documentElement.setAttribute('data-theme', currentTheme);
    updateThemeIcon(currentTheme);

    if (themeToggleBtn) {
      themeToggleBtn.addEventListener('click', () => {
        currentTheme = currentTheme === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', currentTheme);
        localStorage.setItem('lankachat_theme', currentTheme);
        updateThemeIcon(currentTheme);
      });
    }
  }

  function updateThemeIcon(theme) {
    if (!themeToggleBtn) return;
    const icon = themeToggleBtn.querySelector('i');
    if (!icon) return;
    if (theme === 'light') {
      icon.className = 'fa-solid fa-moon';
      themeToggleBtn.title = 'Switch to Dark Mode';
    } else {
      icon.className = 'fa-solid fa-sun';
      themeToggleBtn.title = 'Switch to Light Mode';
    }
  }

  // --- PROFILE SETUP EVENTS ---
  // Avatar Picker Selection
  avatarSelector.addEventListener('click', (e) => {
    const option = e.target.closest('.avatar-option');
    if (!option) return;
    
    document.querySelectorAll('.avatar-option').forEach(el => el.classList.remove('active'));
    option.classList.add('active');
    myProfile.avatar = option.dataset.avatar;
  });

  // Start Chat button
  startChatBtn.addEventListener('click', () => {
    const username = setupUsername.value.trim();
    if (!username) {
      alert('Please enter a nickname to join the chat.');
      return;
    }
    
    myProfile.username = username;
    localStorage.setItem('lankachat_profile', JSON.stringify(myProfile));
    setupModal.classList.add('hidden');
    connectSocket();
  });

  // --- SOCKET CONNECTION & EVENTS ---
  function connectSocket() {
    // Update header info
    myUsernameTxt.textContent = myProfile.username;
    
    // Get avatar seed url
    const avatarUrl = getAvatarUrl(myProfile.avatar);
    myAvatarImg.src = avatarUrl;

    // Connect to server (runs on same host and port)
    socket = io();

    socket.on('connect', () => {
      console.log('Connected to LankaChat Server');
      // Join Room
      socket.emit('user:join', myProfile);
    });

    // List of Active Users
    socket.on('user:list', (usersList) => {
      // Exclude myself
      activeUsers = usersList.filter(u => u.id !== socket.id);
      activeUserCount.textContent = activeUsers.length;
      
      // Update sidebar list if on users tab
      if (activeTab === 'users') {
        renderActiveUsers();
      }
    });

    // Handle Historical Server Messages (Optional fallback sync)
    socket.on('chat:history', (history) => {
      // Sync only missing messages in lobby
      if (!chatHistoryCache['lobby']) {
        chatHistoryCache['lobby'] = [];
      }
      
      history.forEach(msg => {
        const exists = chatHistoryCache['lobby'].some(m => m.id === msg.id);
        if (!exists) {
          chatHistoryCache['lobby'].push(msg);
        }
      });
      
      saveChatHistory();
      if (activeChat === 'lobby') {
        renderMessages();
      }
    });

    // Handle Incoming Messages
    socket.on('chat:message', (msg) => {
      const chatKey = msg.type === 'system' ? 'lobby' : (msg.senderId === socket.id ? activeChat : (msg.senderId));
      const targetRoom = msg.type === 'system' ? 'lobby' : (activeChat === 'lobby' ? 'lobby' : msg.senderId);
      
      if (!chatHistoryCache[targetRoom]) {
        chatHistoryCache[targetRoom] = [];
      }
      
      // Prevent duplicates
      const exists = chatHistoryCache[targetRoom].some(m => m.id === msg.id);
      if (!exists) {
        chatHistoryCache[targetRoom].push(msg);
        saveChatHistory();
      }

      // If active conversation is this room/user, mark as read immediately
      if (activeChat === targetRoom) {
        renderMessages();
        scrollToBottom();
        
        // Emit read receipt back to sender
        if (msg.senderId && msg.senderId !== socket.id) {
          socket.emit('chat:read_receipt', { messageId: msg.id, senderId: msg.senderId });
        }
      } else {
        // Play notification sound
        if (document.hidden || activeChat !== targetRoom) {
          playNotificationBeep();
        }
        
        // Show unread indicator or update sidebar preview
        updateSidebarPreviews(targetRoom, msg);
        
        // Emit delivered receipt back to sender
        if (msg.senderId && msg.senderId !== socket.id) {
          socket.emit('chat:delivered_receipt', { messageId: msg.id, senderId: msg.senderId });
        }
      }
    });

    // Single Tick Update (Sent confirmed)
    socket.on('chat:sent_receipt', (data) => {
      updateMessageStatus(activeChat, data.messageId, 'sent');
    });

    // Double Tick Update (Delivered)
    socket.on('chat:delivered_update', (data) => {
      // data: { messageId, receiverId }
      updateMessageStatus(activeChat, data.messageId, 'delivered');
    });

    // Blue Tick Update (Read)
    socket.on('chat:read_update', (data) => {
      // data: { messageId, receiverId }
      updateMessageStatus(activeChat, data.messageId, 'read');
    });

    // Typing Status
    socket.on('chat:typing', (data) => {
      // Show indicator only if we are chatting with that specific user
      if (activeChat === data.id || (activeChat === 'lobby' && data.isTyping)) {
        if (data.isTyping) {
          typingIndicatorText.textContent = `${data.username} is typing...`;
          typingIndicatorWrapper.style.display = 'flex';
        } else {
          typingIndicatorWrapper.style.display = 'none';
        }
      }
    });
  }

  // --- TYPING TRANSLITERATION ENGINE (SINGLISH) ---
  messageInput.addEventListener('input', (e) => {
    // Auto resize text area
    messageInput.style.height = 'auto';
    messageInput.style.height = (messageInput.scrollHeight) + 'px';

    // Show/hide send button
    if (messageInput.value.trim().length > 0) {
      sendMessageBtn.classList.remove('hidden');
      recordVoiceBtn.classList.add('hidden');
    } else {
      sendMessageBtn.classList.add('hidden');
      recordVoiceBtn.classList.remove('hidden');
    }

    // Transliterate
    if (isSinglishMode && messageInput.value.length > 0) {
      const originalText = messageInput.value;
      const start = messageInput.selectionStart;
      const oldLen = originalText.length;
      
      // Transliterate entire field
      const convertedText = Singlish.transliterate(originalText);
      messageInput.value = convertedText;
      
      // Adjust cursor position to handle shrinking/expanding character combinations
      const newLen = convertedText.length;
      const diff = newLen - oldLen;
      const newCursor = start + diff;
      messageInput.setSelectionRange(newCursor, newCursor);
    }
    
    // Typing status emitter (Socket.io)
    sendTypingStatus(true);
  });

  // Toggle Singlish Mode
  toggleSinglishBtn.addEventListener('click', () => {
    isSinglishMode = !isSinglishMode;
    updateSinglishToggleView();
    messageInput.focus();
  });

  function updateSinglishToggleView() {
    if (isSinglishMode) {
      toggleSinglishBtn.classList.add('active');
      singlishStatusWrapper.classList.add('active');
    } else {
      toggleSinglishBtn.classList.remove('active');
      singlishStatusWrapper.classList.remove('active');
    }
  }

  // --- VOICE RECORDING HANDLERS ---
  recordVoiceBtn.addEventListener('click', async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert('Your browser does not support recording voice notes. Ensure you are accessing via a secure connection.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream);
      audioChunks = [];

      mediaRecorder.ondataavailable = (event) => {
        audioChunks.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
        
        // Convert audio to base64
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64Audio = reader.result;
          sendMessage('audio', base64Audio);
        };
        
        // Stop all audio tracks to free microphone
        stream.getTracks().forEach(track => track.stop());
      };

      // Start Recording
      mediaRecorder.start();
      voiceRecorderPanel.classList.remove('hidden');
      
      // Start Recording Timer
      recordDuration = 0;
      recordTimeTxt.textContent = '00:00';
      clearInterval(recordTimerInterval);
      recordTimerInterval = setInterval(() => {
        recordDuration++;
        const mins = String(Math.floor(recordDuration / 60)).padStart(2, '0');
        const secs = String(recordDuration % 60).padStart(2, '0');
        recordTimeTxt.textContent = `${mins}:${secs}`;
      }, 1000);

    } catch (err) {
      console.error('Microphone access denied:', err);
      alert('Unable to access microphone. Please check your browser microphone settings.');
    }
  });

  cancelRecordBtn.addEventListener('click', () => {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.onstop = null; // Prevent sending message
      mediaRecorder.stop();
    }
    stopRecordingUI();
  });

  stopAndSendRecordBtn.addEventListener('click', () => {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
    stopRecordingUI();
  });

  function stopRecordingUI() {
    voiceRecorderPanel.classList.add('hidden');
    clearInterval(recordTimerInterval);
    recordDuration = 0;
  }

  // --- MESSAGE ACTIONS & RENDERING ---
  sendMessageBtn.addEventListener('click', () => {
    const text = messageInput.value.trim();
    if (!text) return;
    
    sendMessage('text', text);
    messageInput.value = '';
    messageInput.style.height = 'auto';
    sendMessageBtn.classList.add('hidden');
    recordVoiceBtn.classList.remove('hidden');
    sendTypingStatus(false);
  });

  // Handle Enter Key in input
  messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessageBtn.click();
    }
  });

  function sendMessage(type, content, extra = {}) {
    const msgId = uuidv4();
    const message = {
      id: msgId,
      senderId: socket.id,
      senderName: myProfile.username,
      senderAvatar: myProfile.avatar,
      type: type, // 'text', 'file', 'image', 'audio'
      content: content,
      timestamp: new Date(),
      status: 'pending', // pending -> sent (ticks)
      ...extra
    };

    // Store in local cache
    if (!chatHistoryCache[activeChat]) {
      chatHistoryCache[activeChat] = [];
    }
    chatHistoryCache[activeChat].push(message);
    saveChatHistory();

    // Render immediately (with single grey tick pending)
    renderMessages();
    scrollToBottom();

    // Emit to server
    if (socket) {
      socket.emit('chat:send', {
        id: msgId,
        type: type,
        content: content,
        ...extra
      });
    }
  }

  // Render all messages of the active chat
  function renderMessages() {
    messagesContainer.innerHTML = '';
    const messages = chatHistoryCache[activeChat] || [];
    
    if (messages.length === 0) {
      messagesContainer.innerHTML = `<div class="system-msg">Send a message to start the conversation!</div>`;
      return;
    }

    messages.forEach(msg => {
      if (msg.type === 'system') {
        const div = document.createElement('div');
        div.className = 'system-msg';
        div.textContent = msg.content;
        messagesContainer.appendChild(div);
        return;
      }

      const isMyMsg = msg.senderId === socket.id;
      
      const row = document.createElement('div');
      row.className = `msg-row ${isMyMsg ? 'sent' : 'received'}`;
      
      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';

      // Sender name if received in lobby group chat
      if (!isMyMsg && activeChat === 'lobby') {
        const senderName = document.createElement('span');
        senderName.className = 'msg-sender-name';
        senderName.textContent = msg.senderName;
        bubble.appendChild(senderName);
      }

      // Render content based on type
      if (msg.type === 'text') {
        const textSpan = document.createElement('span');
        textSpan.className = 'msg-text';
        textSpan.textContent = msg.content;
        bubble.appendChild(textSpan);
      } 
      else if (msg.type === 'image') {
        const imgWrapper = document.createElement('div');
        imgWrapper.className = 'msg-image-wrapper';
        const img = document.createElement('img');
        img.src = msg.content;
        img.alt = 'Uploaded Image';
        img.onload = scrollToBottom;
        imgWrapper.appendChild(img);
        
        // Full size image toggle on click
        imgWrapper.addEventListener('click', () => {
          window.open(msg.content, '_blank');
        });
        
        bubble.appendChild(imgWrapper);
      } 
      else if (msg.type === 'file') {
        const fileCard = document.createElement('a');
        fileCard.className = 'msg-file-card';
        fileCard.href = msg.content;
        fileCard.download = msg.fileName || 'file';
        
        fileCard.innerHTML = `
          <div class="file-card-icon">
            <i class="fa-solid fa-file-arrow-down"></i>
          </div>
          <div class="file-card-details">
            <div class="file-card-name">${msg.fileName || 'File'}</div>
            <div class="file-card-size">${formatBytes(msg.fileSize || 0)}</div>
          </div>
          <div class="file-card-download">
            <i class="fa-solid fa-download"></i>
          </div>
        `;
        bubble.appendChild(fileCard);
      } 
      else if (msg.type === 'audio') {
        const audioPlayer = createCustomAudioPlayer(msg.content, msg.senderAvatar, isMyMsg);
        bubble.appendChild(audioPlayer);
      }

      // Metadata (Time + Ticks)
      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      const timeSpan = document.createElement('span');
      timeSpan.textContent = formatTime(msg.timestamp);
      meta.appendChild(timeSpan);

      // Render Ticks for sent messages
      if (isMyMsg) {
        const tick = document.createElement('i');
        if (msg.status === 'pending') {
          tick.className = 'fa-solid fa-clock tick-icon sent';
        } else if (msg.status === 'sent') {
          tick.className = 'fa-solid fa-check tick-icon sent';
        } else if (msg.status === 'delivered') {
          tick.className = 'fa-solid fa-check-double tick-icon delivered';
        } else if (msg.status === 'read') {
          tick.className = 'fa-solid fa-check-double tick-icon read';
        }
        meta.appendChild(tick);
      }

      bubble.appendChild(meta);
      row.appendChild(bubble);
      messagesContainer.appendChild(row);
    });
  }

  // Custom Audio Player generator for Voice Notes (WhatsApp styled with playback speed)
  function createCustomAudioPlayer(base64Data, senderAvatar, isMyMsg) {
    const wrapper = document.createElement('div');
    wrapper.className = 'voice-msg-player';

    // Avatar wrapper on left
    const avatarWrapper = document.createElement('div');
    avatarWrapper.className = 'voice-player-avatar-wrapper';
    
    const avatarImg = document.createElement('img');
    avatarImg.className = 'voice-player-avatar';
    avatarImg.src = getAvatarUrl(senderAvatar || 'avatar_1');
    avatarWrapper.appendChild(avatarImg);
    
    // Tiny mic icon overlay
    const micBadge = document.createElement('span');
    micBadge.className = 'voice-player-mic-badge';
    micBadge.innerHTML = '<i class="fa-solid fa-microphone"></i>';
    avatarWrapper.appendChild(micBadge);
    
    wrapper.appendChild(avatarWrapper);

    // Play/Pause button
    const playBtn = document.createElement('button');
    playBtn.className = 'voice-player-play-btn';
    playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
    wrapper.appendChild(playBtn);
    
    const timeline = document.createElement('div');
    timeline.className = 'voice-timeline';
    
    // Waveform simulation
    const waveContainer = document.createElement('div');
    waveContainer.className = 'voice-wave-container';
    
    // Create random mock waveform bars
    const barCount = 18;
    for (let i = 0; i < barCount; i++) {
      const bar = document.createElement('span');
      bar.className = 'voice-wave-bar';
      bar.style.height = `${Math.floor(Math.random() * 12) + 4}px`;
      bar.style.width = '2.5px';
      bar.style.backgroundColor = 'var(--text-muted)';
      bar.style.opacity = '0.5';
      bar.style.borderRadius = '1.2px';
      waveContainer.appendChild(bar);
    }
    
    const timeInfo = document.createElement('div');
    timeInfo.className = 'voice-time-info';
    const durationTxt = document.createElement('span');
    durationTxt.textContent = '0:00';
    timeInfo.appendChild(durationTxt);

    timeline.appendChild(waveContainer);
    timeline.appendChild(timeInfo);
    wrapper.appendChild(timeline);

    // Speed button on the right
    const speedBtn = document.createElement('button');
    speedBtn.className = 'audio-speed-btn';
    speedBtn.textContent = '1.0x';
    wrapper.appendChild(speedBtn);

    // Load Audio in-memory
    const audio = new Audio(base64Data);
    let currentSpeed = 1.0;
    
    audio.addEventListener('loadedmetadata', () => {
      const mins = Math.floor(audio.duration / 60);
      const secs = String(Math.floor(audio.duration % 60)).padStart(2, '0');
      durationTxt.textContent = `${mins}:${secs}`;
    });

    audio.addEventListener('timeupdate', () => {
      const progressPercent = (audio.currentTime / audio.duration) * 100;
      
      // Update color of waveform bars based on play progress
      const bars = waveContainer.children;
      const activeBarCount = Math.floor((progressPercent / 100) * bars.length);
      
      for (let i = 0; i < bars.length; i++) {
        if (i < activeBarCount) {
          bars[i].style.backgroundColor = 'var(--brand-color)';
          bars[i].style.opacity = '1';
        } else {
          bars[i].style.backgroundColor = 'var(--text-muted)';
          bars[i].style.opacity = '0.5';
        }
      }
      
      // Update duration text as it plays
      const mins = Math.floor(audio.currentTime / 60);
      const secs = String(Math.floor(audio.currentTime % 60)).padStart(2, '0');
      durationTxt.textContent = `${mins}:${secs}`;
    });

    audio.addEventListener('ended', () => {
      playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
      // Reset waveform colors
      Array.from(waveContainer.children).forEach(bar => {
        bar.style.backgroundColor = 'var(--text-muted)';
        bar.style.opacity = '0.5';
      });
      audio.currentTime = 0;
    });

    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (audio.paused) {
        audio.play();
        playBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
      } else {
        audio.pause();
        playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
      }
    });

    speedBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentSpeed === 1.0) {
        currentSpeed = 1.5;
      } else if (currentSpeed === 1.5) {
        currentSpeed = 2.0;
      } else {
        currentSpeed = 1.0;
      }
      audio.playbackRate = currentSpeed;
      speedBtn.textContent = `${currentSpeed.toFixed(1)}x`;
    });

    return wrapper;
  }

  // --- SIDEBAR HANDLERS (TABS AND LISTS) ---
  tabRoomsBtn.addEventListener('click', () => {
    activeTab = 'rooms';
    tabRoomsBtn.classList.add('active');
    tabUsersBtn.classList.remove('active');
    roomsListSection.classList.add('active');
    usersListSection.classList.remove('active');
  });

  tabUsersBtn.addEventListener('click', () => {
    activeTab = 'users';
    tabUsersBtn.classList.add('active');
    tabRoomsBtn.classList.remove('active');
    usersListSection.classList.add('active');
    roomsListSection.classList.remove('active');
    renderActiveUsers();
  });

  // Render online users in Sidebar list
  function renderActiveUsers() {
    usersListSection.innerHTML = '';
    
    if (activeUsers.length === 0) {
      usersListSection.innerHTML = `<div class="empty-list-msg">No active users connected yet.</div>`;
      return;
    }

    activeUsers.forEach(user => {
      const item = document.createElement('div');
      item.className = `list-item ${activeChat === user.id ? 'active' : ''}`;
      item.dataset.userId = user.id;

      const avatarUrl = getAvatarUrl(user.avatar);
      
      item.innerHTML = `
        <div class="avatar-container">
          <img src="${avatarUrl}" alt="${user.username}">
          <span class="status-badge online"></span>
        </div>
        <div class="item-details">
          <div class="item-header">
            <h4>${user.username}</h4>
            <span class="item-time">Active</span>
          </div>
          <p class="item-preview">Local Network User</p>
        </div>
      `;

      item.addEventListener('click', () => {
        selectChat(user.id, user.username, avatarUrl);
      });

      usersListSection.appendChild(item);
    });
  }

  // Lobby Click Event
  document.querySelector('[data-room="lobby"]').addEventListener('click', (e) => {
    document.querySelectorAll('.list-item').forEach(el => el.classList.remove('active'));
    e.currentTarget.classList.add('active');
    selectChat('lobby', 'General Lobby', '');
  });

  // Handle switching conversations
  function selectChat(chatId, name, avatarUrl) {
    activeChat = chatId;
    activeChatName = name;
    activeChatAvatar = avatarUrl;

    noChatPlaceholder.classList.add('hidden');
    chatWindow.classList.remove('hidden');
    chatTitle.textContent = name;
    
    const chatHeaderIcon = document.getElementById('chatHeaderIcon');
    if (chatId === 'lobby') {
      chatSubTitle.textContent = 'General Lobby (Active Members)';
      chatHeaderIcon.innerHTML = `<i class="fa-solid fa-comments"></i>`;
    } else {
      chatSubTitle.textContent = 'Active online';
      chatHeaderIcon.innerHTML = `<img src="${avatarUrl}" alt="${name}">`;
    }

    // Mark all received messages in this conversation as read
    const cache = chatHistoryCache[chatId] || [];
    cache.forEach(msg => {
      if (msg.senderId !== socket.id && msg.status !== 'read') {
        msg.status = 'read';
        socket.emit('chat:read_receipt', { messageId: msg.id, senderId: msg.senderId });
      }
    });
    saveChatHistory();

    // Render new panel messages
    renderMessages();
    scrollToBottom();
    messageInput.focus();

    // Mobile view drawer toggling
    if (window.innerWidth <= 900) {
      chatArea.classList.add('active');
    }
  }

  // --- ATTACHMENTS (FILES & IMAGES) ---
  attachBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    attachMenu.classList.toggle('show');
    emojiPicker.classList.remove('show');
  });

  document.addEventListener('click', () => {
    attachMenu.classList.remove('show');
    emojiPicker.classList.remove('show');
  });

  attachImageBtn.addEventListener('click', () => {
    imageInput.click();
  });

  attachFileBtn.addEventListener('click', () => {
    fileInput.click();
  });

  // Image File Upload
  imageInput.addEventListener('change', () => {
    const file = imageInput.files[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) { // 10MB Limit
      alert('Image size must be less than 10MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      sendMessage('image', e.target.result);
    };
    reader.readAsDataURL(file);
    imageInput.value = ''; // Reset
  });

  // Standard Document File Upload
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) { // 10MB Limit
      alert('File size must be less than 10MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      sendMessage('file', e.target.result, {
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type
      });
    };
    reader.readAsDataURL(file);
    fileInput.value = ''; // Reset
  });

  // --- EMOJI PICKER ---
  emojiBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    emojiPicker.classList.toggle('show');
    attachMenu.classList.remove('show');
  });

  emojiPicker.addEventListener('click', (e) => {
    const item = e.target.closest('.emoji-item');
    if (!item) return;
    
    const emoji = item.textContent.trim();
    if (emoji === 'Sinhala') {
      isSinglishMode = !isSinglishMode;
      updateSinglishToggleView();
    } else {
      // Insert emoji at current cursor position
      const start = messageInput.selectionStart;
      const end = messageInput.selectionEnd;
      const text = messageInput.value;
      messageInput.value = text.substring(0, start) + emoji + text.substring(end);
      messageInput.focus();
      messageInput.setSelectionRange(start + emoji.length, start + emoji.length);
      
      // Trigger input events
      sendMessageBtn.classList.remove('hidden');
      recordVoiceBtn.classList.add('hidden');
    }
  });

  // --- MODALS & NETWORK DETAILS ---
  infoBtn.addEventListener('click', () => {
    infoModal.classList.remove('hidden');
  });

  closeInfoModalBtn.addEventListener('click', () => {
    infoModal.classList.add('hidden');
  });
  
  closeInfoModalBtn2.addEventListener('click', () => {
    infoModal.classList.add('hidden');
  });

  // Fetch local network IP addresses from host node server
  async function fetchHostIp() {
    try {
      const response = await fetch('/api/ip');
      const data = await response.json();
      
      let hostUrl = '';
      if (data.ips && data.ips.length > 0) {
        // Find Wi-Fi IP preferred, or first IPv4
        const wifiIp = data.ips.find(ip => ip.interface.toLowerCase().includes('wi-fi') || ip.interface.toLowerCase().includes('wlan')) || data.ips[0];
        hostUrl = `http://${wifiIp.address}:${data.port}`;
        hostIpUrl.textContent = hostUrl;
        infoHostIpUrl.textContent = hostUrl;
      } else {
        hostUrl = `http://localhost:${data.port}`;
        hostIpUrl.textContent = hostUrl;
        infoHostIpUrl.textContent = hostUrl;
      }

      // Fetch QR Code for hostUrl
      try {
        const qrResponse = await fetch(`/api/qr?text=${encodeURIComponent(hostUrl)}`);
        const qrData = await qrResponse.json();
        if (qrData.qr) {
          document.getElementById('qrCodeImg').src = qrData.qr;
        }
      } catch (qrErr) {
        console.error('Failed to generate connection QR:', qrErr);
      }
    } catch (err) {
      console.error('Failed to get host IP info:', err);
      const currentOrigin = window.location.origin;
      hostIpUrl.textContent = currentOrigin;
      infoHostIpUrl.textContent = currentOrigin;

      // Fetch QR Code fallback for window.location.origin
      try {
        const qrResponse = await fetch(`/api/qr?text=${encodeURIComponent(currentOrigin)}`);
        const qrData = await qrResponse.json();
        if (qrData.qr) {
          document.getElementById('qrCodeImg').src = qrData.qr;
        }
      } catch (qrErr) {
        console.error('Failed to generate connection QR fallback:', qrErr);
      }
    }
  }

  // Copy IP address copy action
  copyIpBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(hostIpUrl.textContent)
      .then(() => {
        alert('Connection URL copied to clipboard!');
      })
      .catch(err => {
        console.error('Copy failed:', err);
      });
  });

  // --- MOBILE VIEWS DRAWER CONTROLS ---
  backBtn.addEventListener('click', () => {
    chatArea.classList.remove('active');
  });

  // Clear Chats locally
  clearChatBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all messages in this conversation?')) {
      chatHistoryCache[activeChat] = [];
      saveChatHistory();
      renderMessages();
    }
  });

  // --- HELPERS ---

  // Generate Dicebear SVG avatars dynamically (completely offline API simulator / fallback urls)
  function getAvatarUrl(avatarId) {
    const seeds = {
      avatar_1: 'https://api.dicebear.com/7.x/bottts/svg?seed=Felix&backgroundColor=b6e3f4',
      avatar_2: 'https://api.dicebear.com/7.x/bottts/svg?seed=Aneka&backgroundColor=d1c4e9',
      avatar_3: 'https://api.dicebear.com/7.x/bottts/svg?seed=Jack&backgroundColor=c8e6c9',
      avatar_4: 'https://api.dicebear.com/7.x/bottts/svg?seed=Milo&backgroundColor=ffecb3',
      avatar_5: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Oliver&backgroundColor=ffccbc',
      avatar_6: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Mia&backgroundColor=f8bbd0',
      avatar_7: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Sasha&backgroundColor=e0f7fa',
      avatar_8: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Leo&backgroundColor=cfd8dc'
    };
    return seeds[avatarId] || seeds.avatar_1;
  }

  // Format File Size
  function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  // Format Time representation
  function formatTime(timestampString) {
    const date = new Date(timestampString);
    const hours = String(date.getHours()).padStart(2, '0');
    const mins = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${mins}`;
  }

  // Scroll messages viewport to bottom
  function scrollToBottom() {
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  // Play simple sound notification on incoming
  function playNotificationBeep() {
    try {
      // In case default wav payload is blocked, synthesize a beautiful custom notification chime
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      
      // WhatsApp-like double high ping
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime); // A5 note
      gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
      
      osc.start(audioCtx.currentTime);
      osc.stop(audioCtx.currentTime + 0.15);

      // Second beep slightly offset
      setTimeout(() => {
        const osc2 = audioCtx.createOscillator();
        const gain2 = audioCtx.createGain();
        osc2.connect(gain2);
        gain2.connect(audioCtx.destination);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(1046.5, audioCtx.currentTime); // C6 note
        gain2.gain.setValueAtTime(0.06, audioCtx.currentTime);
        gain2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);
        osc2.start(audioCtx.currentTime);
        osc2.stop(audioCtx.currentTime + 0.2);
      }, 80);
      
    } catch (e) {
      console.warn('Synth beep failed, trying audio element:', e);
      notificationSound.play().catch(() => {});
    }
  }

  // Save Chat History cache locally
  function saveChatHistory() {
    localStorage.setItem('lankachat_history', JSON.stringify(chatHistoryCache));
  }

  // Local helper for single/double/blue ticks updating
  function updateMessageStatus(chatId, messageId, status) {
    const cache = chatHistoryCache[chatId] || [];
    const msg = cache.find(m => m.id === messageId);
    
    if (msg) {
      // Do not downgrade status (e.g. read shouldn't become delivered)
      const statusHierarchy = { pending: 0, sent: 1, delivered: 2, read: 3 };
      if (statusHierarchy[status] > statusHierarchy[msg.status]) {
        msg.status = status;
        saveChatHistory();
        if (activeChat === chatId) {
          renderMessages();
        }
      }
    }
  }

  // Emitters helper for typing status (debounced)
  function sendTypingStatus(typing) {
    if (!socket) return;
    
    if (typing) {
      if (!isTyping) {
        isTyping = true;
        socket.emit('chat:typing', true);
      }
      
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => {
        isTyping = false;
        socket.emit('chat:typing', false);
      }, 2000);
    } else {
      isTyping = false;
      clearTimeout(typingTimeout);
      socket.emit('chat:typing', false);
    }
  }

  // UUID generator
  function uuidv4() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  // Update sidebar last message summary
  function updateSidebarPreviews(chatId, msg) {
    const time = formatTime(msg.timestamp);
    let preview = '';
    
    if (msg.type === 'text') preview = msg.content;
    else if (msg.type === 'image') preview = '📷 Photo';
    else if (msg.type === 'file') preview = '📁 File';
    else if (msg.type === 'audio') preview = '🎤 Voice Note';

    if (chatId === 'lobby') {
      document.getElementById('lobbyTime').textContent = time;
      document.getElementById('lobbyPreview').textContent = `${msg.senderName}: ${preview}`;
    }
  }

  // Handle message read status on window focus
  window.addEventListener('focus', () => {
    if (!socket) return;
    const cache = chatHistoryCache[activeChat] || [];
    let updated = false;

    cache.forEach(msg => {
      if (msg.senderId !== socket.id && msg.status !== 'read') {
        msg.status = 'read';
        socket.emit('chat:read_receipt', { messageId: msg.id, senderId: msg.senderId });
        updated = true;
      }
    });

    if (updated) {
      saveChatHistory();
      renderMessages();
    }
  });
});
