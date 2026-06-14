const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const os = require('os');
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e7 // Increase payload limit to 10MB for file sharing
});

// Serve static files from the 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// API Endpoint to get the host's local IP address
app.get('/api/ip', (req, res) => {
  const ips = getLocalIPs();
  res.json({
    port: PORT,
    ips: ips
  });
});

// API Endpoint to generate QR code for a given text
app.get('/api/qr', async (req, res) => {
  try {
    const text = req.query.text;
    if (!text) {
      return res.status(400).json({ error: 'Text query parameter is required' });
    }
    const qrDataUrl = await QRCode.toDataURL(text, {
      margin: 2,
      width: 240
    });
    res.json({ qr: qrDataUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Store active users: socket.id -> { username, avatar, status }
const users = new Map();
// Store messages in memory for session sync (optional, last 100 messages)
const messageHistory = [];

// Get local IPv4 addresses (Wi-Fi or LAN)
function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  
  for (const interfaceName in interfaces) {
    for (const iface of interfaces[interfaceName]) {
      // Skip loopback and non-IPv4 addresses
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push({
          interface: interfaceName,
          address: iface.address
        });
      }
    }
  }
  return addresses;
}

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // Send message history to the newly connected user
  socket.emit('chat:history', messageHistory.slice(-50));

  // User Joins Chat
  socket.on('user:join', (userData) => {
    const user = {
      id: socket.id,
      username: userData.username || 'Anonymous',
      avatar: userData.avatar || 'avatar_1',
      status: 'online',
      joinedAt: new Date()
    };
    users.set(socket.id, user);

    // Broadcast current user list to all
    io.emit('user:list', Array.from(users.values()));
    
    // Broadcast join message
    const joinMsg = {
      id: uuidv4(),
      type: 'system',
      content: `${user.username} joined the chat.`,
      timestamp: new Date()
    };
    messageHistory.push(joinMsg);
    io.emit('chat:message', joinMsg);
  });

  // Handle Chat Messages (text, files, audio)
  socket.on('chat:send', (msgData) => {
    const user = users.get(socket.id);
    if (!user) return;

    const message = {
      id: msgData.id || uuidv4(),
      senderId: socket.id,
      senderName: user.username,
      senderAvatar: user.avatar,
      type: msgData.type || 'text', // 'text', 'file', 'image', 'audio'
      content: msgData.content,
      fileName: msgData.fileName || null,
      fileSize: msgData.fileSize || null,
      fileType: msgData.fileType || null,
      timestamp: new Date(),
      status: 'sent' // Ticks: sent, delivered, read
    };

    messageHistory.push(message);
    // Limit history size to 100
    if (messageHistory.length > 100) messageHistory.shift();

    // Broadcast message to everyone
    socket.broadcast.emit('chat:message', message);
    
    // Send message back to sender with 'sent' status confirmed
    socket.emit('chat:sent_receipt', { messageId: message.id });
  });

  // Typing Indicators
  socket.on('chat:typing', (isTyping) => {
    const user = users.get(socket.id);
    if (user) {
      socket.broadcast.emit('chat:typing', {
        id: socket.id,
        username: user.username,
        isTyping: isTyping
      });
    }
  });

  // Message Delivered Receipt (sender gets double tick)
  socket.on('chat:delivered_receipt', (data) => {
    // data: { messageId, senderId }
    if (data.senderId && io.sockets.sockets.get(data.senderId)) {
      io.to(data.senderId).emit('chat:delivered_update', {
        messageId: data.messageId,
        receiverId: socket.id
      });
    }
  });

  // Message Read Receipt (sender gets blue tick)
  socket.on('chat:read_receipt', (data) => {
    // data: { messageId, senderId }
    if (data.senderId && io.sockets.sockets.get(data.senderId)) {
      io.to(data.senderId).emit('chat:read_update', {
        messageId: data.messageId,
        receiverId: socket.id
      });
    }
  });

  // Handle Disconnect
  socket.on('disconnect', () => {
    const user = users.get(socket.id);
    if (user) {
      console.log(`User disconnected: ${user.username} (${socket.id})`);
      users.delete(socket.id);
      
      // Update list
      io.emit('user:list', Array.from(users.values()));
      
      // Broadcast leave system message
      const leaveMsg = {
        id: uuidv4(),
        type: 'system',
        content: `${user.username} left the chat.`,
        timestamp: new Date()
      };
      messageHistory.push(leaveMsg);
      io.emit('chat:message', leaveMsg);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log('\n==================================================');
  console.log(`🚀 Offline Local Chat Server is running on port ${PORT}`);
  console.log('==================================================');
  console.log('🔗 Devices on the same Wi-Fi / local network can connect using these URLs:');
  console.log(`   - Host Machine: http://localhost:${PORT}`);
  
  const ips = getLocalIPs();
  if (ips.length > 0) {
    ips.forEach(ip => {
      console.log(`   - Local Wi-Fi/LAN IP (${ip.interface}): http://${ip.address}:${PORT}`);
    });
  } else {
    console.log('   - [Warning] No active Wi-Fi or local network interface detected. Ensure you are connected to a router/hotspot.');
  }
  console.log('==================================================\n');
});
