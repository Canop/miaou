// handles !!pm and the pm button

const	err = require('./err.js'),
	ws = require('./ws.js');


exports.configure = function(miaou){
	return this;
}

let openPmRoom = exports.openPmRoom = async function(con, shoe, otherUserId, otherUserName){
	if (!shoe.room) return;
	try {
		let otherUser = await (otherUserId ? con.getUserById(otherUserId) : con.getUserByName(otherUserName));
		if (!otherUser) throw err.client(`User ${otherUserId||otherUserName} not found`);
		let lounge = await con.getLounge(shoe.completeUser, otherUser);
		let m = await con.storeMessage({
			content:`${otherUser.name} has been invited to join this private room.`,
			author:shoe.publicUser.id, authorname:shoe.publicUser.name,
			room:lounge.id,
			created:Date.now()/1000|0
		});
		let socket = shoe.userSocket(otherUser.id) || ws.anyUserSocket(otherUser.id);
		if (socket) {
			socket.emit('invitation', {room:lounge.id, byname:shoe.publicUser.name, message:m.id});
		} else {
			await con.storePing(lounge.id, otherUser.id, m.id);
		}
		shoe.socket.emit('pm_room', lounge.id)
	} catch (e) {
		if (e.isclient) throw e;
		console.log('ERR in PM :', e);
	}
}

exports.registerCommands = function(registerCommand){
	registerCommand({
		name: "pm",
		fun: async function(ct){
			let m = ct.args.match(/@([\w-]{3,})/);
			if (!m) throw "missing username in !!pm command";
			ct.silent = true;
			ct.nostore = true;
			await openPmRoom(this, ct.shoe, 0, m[1]);
			ct.end();
		},
		help: "open a dialog room to discuss with a specific user. Usage : `!!pm @someuser`",
		filter: room => !room.dialog
	});
}
