var	db,
	path = require('path');

function onCommand(ct){
	var	m = ct.message,
		lines = m.content.split('\n'),
		itemlines = lines.filter(l=> /^(\d+\.|\*)\s+/.test(l));
	if (!itemlines.length) throw 'Nothing asked';
}

// tells whether the message is a survey of the room of the shoe
async function isRoomSurvey(con, shoe, mid){
	if (!shoe.room) return false;
	let row = await con.queryOptionalRow(
		"select content from message where id=$1 and room=$2",
		[mid, shoe.room.id],
		"survey / check_message"
	);
	return !!row && /^\s*!!survey\b/.test(row.content);
}

// handles the message by which a user votes
function wsvote(shoe, userdata){
	let mid = userdata.mid;
	if (!Number.isInteger(userdata.vote)) return;
	db.do(async function(con){
		if (!await isRoomSurvey(con, shoe, mid)) return;
		await con.execute(
			"delete from survey_vote where message=$1 and player=$2",
			[mid, shoe.completeUser.id],
			"survey / remove_vote"
		);
		if (userdata.vote >= 0) {
			await con.execute(
				"insert into survey_vote (message, player, item) values ($1, $2, $3)",
				[mid, shoe.completeUser.id, userdata.vote],
				"survey / insert_vote"
			);
		}
		let rows = await con.queryRows(
			"select item, count(*) nb from survey_vote where message=$1 group by item",
			[mid],
			"survey / list_votes"
		);
		let data = {mid:mid, votes:{}};
		for (let row of rows) {
			data.votes[row.item] = row.nb;
		}
		shoe.emitToRoom('survey.votes', data);
	});
}

// handles messages querying votes
function wsvotes(shoe, mid){
	db.do(async function(con){
		if (!await isRoomSurvey(con, shoe, mid)) return;
		let data = {mid:mid};
		let row = await con.queryOptionalRow(
			"select item from survey_vote where message=$1 and player=$2",
			[mid, shoe.completeUser.id],
			"survey / user vote"
		);
		data.vote = row ? row.item : -1;
		let rows = await con.queryRows(
			"select item, count(*) nb from survey_vote where message=$1 group by item",
			[mid],
			"survey / list_votes"
		);
		data.votes = {};
		for (let row of rows) {
			data.votes[row.item] = row.nb;
		}
		shoe.emit('survey.votes', data);
	});
}

exports.onNewShoe = function(shoe){
	shoe.socket
	.on('survey.vote', function(arg){
		wsvote(shoe, arg)
	})
	.on('survey.votes', function(arg){
		wsvotes(shoe, arg)
	})
}

exports.onReceiveMessage = function(shoe, m){
	// what could we do to prevent cheating ?
}

exports.registerCommands = function(cb){
	cb({
		name:'survey', fun:onCommand,
		help:"starts a survey. Type `!!help !!survey` for detailed information",
		detailedHelp: "Example:"
			+"\n#lang-md"
			+ "\n    !!survey What's your favorite colour?"
			+ "\n    * Red"
			+ "\n    * Dark Red"
			+ "\n    * Light Red"
			+ "\n    * Purple"
			+ "\n    * Octarine"
	});
}


exports.init = function(miaou){
	db = miaou.db;
	db.upgrade('survey', path.resolve(__dirname, 'sql'));
}
