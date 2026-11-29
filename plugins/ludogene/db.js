// returns a promise solved with messages, each of them
// containing a valid loaded game (g)
// con must be an open connection to the DB
// roomId is optional (if not provided, all public rooms are searched)
exports.getGameMessages = async function(con, roomId){
	let rows;
	if (roomId) {
		rows = await con.queryRows(
			"select message.id, room, content, created, changed"+
			" from message join room on message.room=room.id"+
			" where room=$1 and content like '!!game %' order by message.id",
			[roomId],
			"ludogene / room_game_messages"
		);
	} else {
		rows = await con.queryRows(
			"select message.id, room, content, created, changed"+
			" from message join room on message.room=room.id"+
			" where room.private is false and content like '!!game %' order by message.id",
			[],
			"ludogene / game_messages"
		);
	}
	let messages = [];
	for (let m of rows) {
		try {
			m.g = JSON.parse(m.content.match(/{.*$/)[0]);
		} catch (e) {
			console.log(`invalid game message id=${m.id}`);
			continue;
		}
		if (m.g) messages.push(m);
	}
	return messages;
}

exports.cleanOldInvitations = function(db, age){
	db.do(async function(con){
		let res = await con.execute(
			"update message set content = replace(content, '\"ask\"', '\"refused\"')"
			+ " where content ~ '!!game @\\w[\\w-]{2,19} \\{\"type\":\"\\w+\",\"status\":\"ask\"'"
			+ " and created<$1",
			[(Date.now()/1000-age)|0],
			"ludogene / auto_decline"
		);
		console.log("Removed", res.rowCount, "old invitation(s)");
	});
}

exports.cleanOldForgottenGames = function(db, age){
	db.do(async function(con){
		let res = await con.execute(
			`update message set content = replace(content, '"running"', '"refused"') where content `
			+ `~ '!!game @\\w[\\w-]{2,19} \\{"type":"\\w+","status":"running".*moves":"[^"]{0,3}"\\}$'`
			+ " and created<$1",
			[(Date.now()/1000-age)|0],
			"ludogene / auto_end_forgotten"
		);
		console.log("Removed", res.rowCount, "old forgotten game(s)");
	});
}
