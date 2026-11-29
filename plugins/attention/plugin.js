// the attention plugin makes it possible for room admin to
// bring attention to pinned messages
// Note that the room parameter in some queries is a security
// measure preventing a user to see in other rooms

const	path = require('path');
var	db;

exports.name = "attention";

exports.init = function(miaou){
	db = miaou.db;
	db.upgrade(exports.name, path.resolve(__dirname, 'sql'));
}

function addAlert(con, roomId, messageId, userId){
	return con.execute(
		"insert into attention_alert (message, room, creator)"+
		" select id, room, $3 from message where id=$1 and room=$2",
		[messageId, roomId, userId],
		"attention / add_alert"
	)
}

function acknowledgeAlert(con, messageId, userId){
	return con.execute(
		"insert into attention_seen (message, player) values ($1,$2)",
		[messageId, userId],
		"attention / ack_alert"
	)
}
async function removeAlert(con, roomId, messageId){
	let res = await con.execute(
		"delete from attention_alert where room=$1 and message=$2",
		[roomId, messageId],
		"attention / delete_alert"
	);
	if (!res.rowCount) throw "no alert to remove";
	await con.execute(
		"delete from attention_seen where message=$1",
		[messageId],
		"attention / delete_alert_seen"
	);
}
function getAlert(con, messageId){
	return con.queryOptionalRow(
		"select a.message, a.creator, a.room, s.player as seen"+
		" from attention_alert a left join attention_seen s on a.message=s.message"+
		" where a.message=$1",
		[messageId],
		"attention / get_alert"
	);
}
exports.onNewShoe = function(shoe){
	shoe.socket
	.on('attention.alert', function(mid){
		shoe.checkAuth('admin');
		db.do(async function(con){
			await addAlert(con, shoe.room.id, +mid, shoe.publicUser.id);
			shoe.emitToRoom('attention.alert', {message:mid, creator:shoe.publicUser.id});
		}, e => console.log("error in attention.alert handling:", e));
	})
	.on('attention.ok', function(mid){
		db.do(
			con => acknowledgeAlert(con, +mid, shoe.publicUser.id),
			e => console.log("error in attention.ok handling:", e)
		);
	})
	.on('attention.remove', function(mid){
		shoe.checkAuth('admin');
		db.do(async function(con){
			await removeAlert(con, shoe.room.id, +mid);
			// todo check we removed something (security)
			shoe.emitToRoom('attention.remove', mid);
		}, e => console.log("error in attention.remove handling:", e));
	})
	.on('attention.query', function(mid){
		db.do(async function(con){
			let alert = await getAlert(con, +mid);
			if (alert) shoe.emitToRoom('attention.alert', alert);
		}, e => console.log("error in getAlert handling:", e));
	})
}
