
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.get("/", (req, res) => {
  res.send("PARSA AIR HOCKEY X ULTRA SERVER ONLINE!");
});

const rooms = new Map();
let waitingPlayer = null;

function createRoomCode() {
  let code;

  do {
    code = Math.random().toString(36)
      .substring(2, 8).toUpperCase();
  } while (rooms.has(code));

  return code;
}

function leaveRoom(socket) {
  const code = socket.data.room;
  if (!code) return;

  const room = rooms.get(code);

  if (room) {
    room.players = room.players.filter(
      id => id !== socket.id
    );

    socket.to(code).emit("opponentLeft");

    if (room.players.length === 0) {
      rooms.delete(code);
    }
  }

  socket.leave(code);
  socket.data.room = null;
}

function enterRoom(socket, code) {
  const room = rooms.get(code);

  if (!room || room.players.length >= 2) {
    return false;
  }

  room.players.push(socket.id);
  socket.join(code);
  socket.data.room = code;

  return true;
}

io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);

  socket.emit("connected", {
    id: socket.id
  });

  // مسابقه سریع
  socket.on("quickMatch", () => {
    if (socket.data.room) {
      leaveRoom(socket);
    }

    if (
      waitingPlayer &&
      waitingPlayer.id !== socket.id &&
      waitingPlayer.connected
    ) {
      const opponent = waitingPlayer;
      waitingPlayer = null;

      const code = createRoomCode();

      rooms.set(code, {
        players: [],
        started: false
      });

      enterRoom(opponent, code);
      enterRoom(socket, code);

      io.to(code).emit("matchFound", {
        room: code,
        players: 2
      });

    } else {
      waitingPlayer = socket;

      socket.emit("waitingForOpponent");
    }
  });

  // لغو جستجوی حریف
  socket.on("cancelMatch", () => {
    if (waitingPlayer?.id === socket.id) {
      waitingPlayer = null;
    }
  });

  // ساخت اتاق خصوصی
  socket.on("createRoom", () => {
    leaveRoom(socket);

    const code = createRoomCode();

    rooms.set(code, {
      players: [],
      started: false
    });

    enterRoom(socket, code);

    socket.emit("roomCreated", {
      room: code
    });
  });

  // ورود به اتاق خصوصی
  socket.on("joinRoom", (data) => {
    const code = String(data?.room || "")
      .trim().toUpperCase();

    if (!code) {
      socket.emit("joinError", "کد اتاق معتبر نیست");
      return;
    }

    const room = rooms.get(code);

    if (!room) {
      socket.emit("joinError", "اتاق پیدا نشد");
      return;
    }

    if (room.players.length >= 2) {
      socket.emit("joinError", "اتاق پر است");
      return;
    }

    leaveRoom(socket);

    enterRoom(socket, code);

    io.to(code).emit("matchFound", {
      room: code,
      players: 2
    });
  });

  // ارسال حرکت بازیکن به حریف
  socket.on("playerMove", (data) => {
    const code = socket.data.room;
    if (!code || !rooms.has(code)) return;

    socket.to(code).emit("opponentMove", data);
  });

  // ارسال وضعیت بازی
  socket.on("gameState", (data) => {
    const code = socket.data.room;
    if (!code || !rooms.has(code)) return;

    socket.to(code).emit("remoteGameState", data);
  });

  // پایان مسابقه
  socket.on("finishGame", (data) => {
    const code = socket.data.room;
    if (!code || !rooms.has(code)) return;

    io.to(code).emit("gameFinished", data);
  });

  socket.on("disconnect", () => {
    if (waitingPlayer?.id === socket.id) {
      waitingPlayer = null;
    }

    leaveRoom(socket);

    console.log("Player disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(
    `PARSA AIR HOCKEY SERVER running on port ${PORT}`
  );
});
