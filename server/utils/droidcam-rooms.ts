export type DroidcamRole = 'sender' | 'receiver';

export interface DroidcamRoomState {
	roomId: string;
	senderSocketId: string | null;
	receiverSocketId: string | null;
	createdAt: number;
	lastActivityAt: number;
}

export interface JoinRoomResult {
	ok: boolean;
	errorCode?: 'INVALID_ROOM' | 'ROOM_ROLE_OCCUPIED';
	message?: string;
	room?: DroidcamRoomState;
	peerSocketId?: string | null;
}

const ROOM_TTL_MS = 6 * 60 * 60 * 1000;

export class DroidcamRoomRegistry {
	private rooms = new Map<string, DroidcamRoomState>();

	static normalizeRoomId(raw: string): string {
		return String(raw || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
	}

	static generatePinRoomId(): string {
		return String(Math.floor(100000 + Math.random() * 900000));
	}

	join(rawRoomId: string, role: DroidcamRole, socketId: string): JoinRoomResult {
		this.pruneExpired();
		const roomId = DroidcamRoomRegistry.normalizeRoomId(rawRoomId);
		if (roomId.length < 4) {
			return {
				ok: false,
				errorCode: 'INVALID_ROOM',
				message: 'Room ID minimal 4 karakter (contoh PIN 6-digit).',
			};
		}

		const now = Date.now();
		const room: DroidcamRoomState = this.rooms.get(roomId) || {
			roomId,
			senderSocketId: null,
			receiverSocketId: null,
			createdAt: now,
			lastActivityAt: now,
		};

		if (role === 'sender') {
			if (room.senderSocketId && room.senderSocketId !== socketId) {
				return {
					ok: false,
					errorCode: 'ROOM_ROLE_OCCUPIED',
					message: `Room ${roomId} sudah memiliki 1 Sender aktif.`,
				};
			}
			room.senderSocketId = socketId;
		} else {
			if (room.receiverSocketId && room.receiverSocketId !== socketId) {
				return {
					ok: false,
					errorCode: 'ROOM_ROLE_OCCUPIED',
					message: `Room ${roomId} sudah memiliki 1 Receiver aktif.`,
				};
			}
			room.receiverSocketId = socketId;
		}

		room.lastActivityAt = now;
		this.rooms.set(roomId, room);

		return {
			ok: true,
			room,
			peerSocketId: role === 'sender' ? room.receiverSocketId : room.senderSocketId,
		};
	}

	leaveSocket(socketId: string): Array<{ roomId: string; role: DroidcamRole; peerSocketId: string | null }> {
		const leftEvents: Array<{ roomId: string; role: DroidcamRole; peerSocketId: string | null }> = [];
		for (const [roomId, room] of this.rooms.entries()) {
			if (room.senderSocketId === socketId) {
				room.senderSocketId = null;
				room.lastActivityAt = Date.now();
				leftEvents.push({ roomId, role: 'sender', peerSocketId: room.receiverSocketId });
			}
			if (room.receiverSocketId === socketId) {
				room.receiverSocketId = null;
				room.lastActivityAt = Date.now();
				leftEvents.push({ roomId, role: 'receiver', peerSocketId: room.senderSocketId });
			}
			if (!room.senderSocketId && !room.receiverSocketId) {
				this.rooms.delete(roomId);
			}
		}
		return leftEvents;
	}

	getRoom(rawRoomId: string): DroidcamRoomState | null {
		const roomId = DroidcamRoomRegistry.normalizeRoomId(rawRoomId);
		return this.rooms.get(roomId) || null;
	}

	private pruneExpired() {
		const cutoff = Date.now() - ROOM_TTL_MS;
		for (const [id, r] of this.rooms.entries()) {
			if (r.lastActivityAt < cutoff) {
				this.rooms.delete(id);
			}
		}
	}
}

export const droidcamRegistry = new DroidcamRoomRegistry();
