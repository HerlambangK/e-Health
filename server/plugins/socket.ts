import { Server as SocketIO } from 'socket.io';
import { droidcamRegistry, type DroidcamRole } from '~/server/utils/droidcam-rooms';

export default defineNitroPlugin((nitroApp) => {
  const io = new SocketIO({
    cors: { origin: true, credentials: true },
  });

  // Store io instance globally for access from API handlers
  (globalThis as any).__io = io;

  // Attach to the underlying HTTP server
  nitroApp.hooks.hook('request', (event) => {
    if (!(globalThis as any).__ioAttached && event.node.req.socket?.server) {
      io.attach(event.node.req.socket.server as any);
      (globalThis as any).__ioAttached = true;
    }
  });

  // Handle connections
  io.on('connection', (socket) => {
    const userId = socket.handshake.auth?.userId;
    const role = socket.handshake.auth?.role;
    const poliId = socket.handshake.query?.poliId;

    // Join personal room
    if (userId) socket.join(`user:${userId}`);
    // Join role room
    if (role) socket.join(`role:${role}`);
    // Join poli room (for queue displays)
    if (poliId) socket.join(`poli:${poliId}`);

    socket.on('join-poli', (id: string) => socket.join(`poli:${id}`));
    socket.on('leave-poli', (id: string) => socket.leave(`poli:${id}`));

    // Web-Based DroidCam WebRTC Signaling (1 Sender + 1 Receiver per Room)
    socket.on(
      'droidcam:join',
      (
        payload: { roomId: string; role: DroidcamRole },
        ack?: (res: any) => void,
      ) => {
        const res = droidcamRegistry.join(
          payload?.roomId,
          payload?.role,
          socket.id,
        );
        if (!res.ok || !res.room) {
          ack?.({ ok: false, errorCode: res.errorCode, message: res.message });
          return;
        }

        const roomChannel = `droidcam:${res.room.roomId}`;
        socket.join(roomChannel);
        ack?.({
          ok: true,
          roomId: res.room.roomId,
          peerReady: Boolean(res.peerSocketId),
        });

        if (res.peerSocketId) {
          io.to(res.peerSocketId).emit('droidcam:peer-joined', {
            roomId: res.room.roomId,
            role: payload.role,
          });
        }
      },
    );

    socket.on(
      'droidcam:signal',
      (payload: {
        roomId: string;
        targetRole: DroidcamRole;
        type: 'offer' | 'answer' | 'ice-candidate' | 'renegotiate';
        data: any;
      }) => {
        const room = droidcamRegistry.getRoom(payload?.roomId);
        if (!room) return;
        const targetSocketId =
          payload.targetRole === 'sender'
            ? room.senderSocketId
            : room.receiverSocketId;
        if (targetSocketId && targetSocketId !== socket.id) {
          io.to(targetSocketId).emit('droidcam:signal', {
            roomId: room.roomId,
            type: payload.type,
            data: payload.data,
          });
        }
      },
    );

    socket.on('droidcam:leave', () => {
      const leftEvents = droidcamRegistry.leaveSocket(socket.id);
      for (const ev of leftEvents) {
        socket.leave(`droidcam:${ev.roomId}`);
        if (ev.peerSocketId) {
          io.to(ev.peerSocketId).emit('droidcam:peer-left', {
            roomId: ev.roomId,
            role: ev.role,
          });
        }
      }
    });

    socket.on('disconnect', () => {
      const leftEvents = droidcamRegistry.leaveSocket(socket.id);
      for (const ev of leftEvents) {
        if (ev.peerSocketId) {
          io.to(ev.peerSocketId).emit('droidcam:peer-left', {
            roomId: ev.roomId,
            role: ev.role,
          });
        }
      }
      console.log(`[Socket.IO] User ${userId || socket.id} disconnected`);
    });
  });

  console.log('[Socket.IO] Server initialized');
});
