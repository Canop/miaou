const	auths = require('./auths.js'),
	ws = require("./ws.js");

var db;

exports.configure = function(miaou){
	db = miaou.db;
	return this;
}

// params : n, room
exports.appGetJsonLastMessages = function(req, res){
	if (!req.user) {
		res.json({error: "no connected user"});
		return;
	}
	let	n = Math.min(+req.query.n||1, 20),
		roomId = +req.query.room;
	db.do(async function(con){
		let room = await con.fetchRoomAndUserAuth(roomId, req.user.id);
		if (room.private && !auths.checkAtLeast(room.auth, 'member')) {
			throw "unauthorized";
		}
		let messages = await con.getMessages(roomId, req.user.id, n, false);
		messages = messages.map(m => ws.clean(m)); // remove !!deleted content, for example
		res.json({ messages });
		if (!messages.length) return;
		let oldestMessageId = messages[messages.length-1].id;
		await con.deleteLastRoomPings(roomId, req.user.id, oldestMessageId);
	}, function(err){
		if (err instanceof db.NoRowError) {
			let e = `no room found for id${roomId}`;
			console.log(e);
			res.json({error: e});
		} else {
			console.log("error in appGetJsonLastMessages:", err);
			res.json({error: err.toString()});
		}
	});
}
