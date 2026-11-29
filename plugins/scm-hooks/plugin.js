// do the dirty work for !!github and !!bitbucket commands enabling
// the publication of bot messages on repository events sent through
// webhooks to Miaou
// Providers are objects {
// 	key: "github"|"bitbucket"
// 	doc(): returns the simple !!help documentation
// 	detailedDoc(): returns the detailed !!help documentation
// }

const	providers = [require("./github.js").provider],
	test = require("./test.js"),
	path = require('path');

var	config,
	ws,
	bots,
	db;

exports.name = "SCM-Hooks";

async function initProvider(con, p){
	let bot = await con.getBot(p.botName);
	p.bot = bot;
	if (p.botAvatar.src!==bot.avatarsrc || p.botAvatar.key!==bot.avatarkey) {
		bot.avatarsrc = p.botAvatar.src;
		bot.avatarkey = p.botAvatar.key;
		await con.updateUser(bot);
	}
	let info = await con.getUserInfo(bot.id);
	if (info.description!==p.botInfo.description) {
		await con.updateUserInfo(bot.id, p.botInfo);
	}
	bots.register(bot);
}

exports.init = async function(miaou){
	config = miaou.config;
	db = miaou.db;
	ws = miaou.lib("ws");
	bots = miaou.lib("bots");
	await db.upgrade(exports.name, path.resolve(__dirname, 'sql'));
	await db.do(async function(con){
		for (let p of providers) {
			await initProvider(con, p);
		}
	});
}

// gives the normal callback that must be configured provider-side
function getCallback(provider){
	return config.server + "/" + provider.key + "-webhook";
}
async function watchRepo(ct, provider, repo){
	try {
		await db.do(async function(con){
			let gh = await con.queryRow(
				"select repo, nb_calls from scm_hook where provider=$1 and repo ilike $2",
				[provider.key, repo],
				"scm-hooks / repo"
			); // throw NRE if unknown
			console.log("SCM Hook found:", gh);
			let ghr = await con.queryRow(
				"insert into scm_hook_room (provider, repo, room) values($1,$2,$3) returning *",
				[provider.key, gh.repo, ct.shoe.room.id],
				"scm-hooks / insert hook_room"
			);
			ct.reply(`The room is now hooked to ${ghr.repo}`);
		});
	} catch (e) {
		if (!(e instanceof db.NoRowError)) throw e;
		ct.reply(
			"No webhook seems to be defined for repository `"+repo+"`.\n"
			+" Check you correctly spelled the repository, then check the webhook configuration"
			+" in the repository settings.\n"
			+" The callback should be `"+getCallback(provider)+"`"
		);
	}
}
function unwatchRepo(ct, provider, repo){
	return db.do(async function(con){
		await con.execute(
			"delete from scm_hook_room where provider=$1 and repo=$2 and room=$3",
			[provider.key, repo, ct.shoe.room.id],
			"scm-hooks / delete hook_room"
		);
		ct.reply(`The room is unhooked from ${repo}`);
	});
}

function listRepos(ct, provider){
	return db.do(async function(con){
		let rows = await con.queryRows(
			"select repo from scm_hook_room where provider=$1 and room=$2",
			[provider.key, ct.shoe.room.id],
			"scm-hooks / delete room_repos"
		);
		if (rows.length) {
			ct.reply(
				"Watched repositories:\n"
				+ rows.map(row => `* [${row.repo}](${provider.repoURL(row.repo)})`).join('\n')
			);
		} else {
			ct.reply("No repository is watched in this room");
		}
	});
}

async function onCommand(ct, provider){
	var m;
	if ((m=ct.args.match(/^watch (?:https?:\/\/github\.com\/)?([\w-]+\/[\w-.]+)/))) {
		ct.shoe.checkAuth("admin");
		await watchRepo.call(this, ct, provider, m[1]);
	} else if ((m=ct.args.match(/^simulate (.*)/))) {
		ct.shoe.checkAuth("admin");
		let req = test.simulate.call(this, ct, provider, m[1]);
		if (req) {
			if (!req.query) {
				req.query = { room: ""+ct.shoe.room.id };
			}
			scmCalling(provider, req);
		}
	} else if ((m=ct.args.match(/^unwatch (?:https?:\/\/github\.com\/)?([\w-]+\/[\w-.]+)/))) {
		ct.shoe.checkAuth("admin");
		await unwatchRepo.call(this, ct, provider, m[1]);
	} else if (ct.args==="list") {
		await listRepos.call(this, ct, provider);
	} else {
		ct.reply("Command not understood. Try `!!help !!"+provider.command+"` for more information.", true);
	}
	ct.end();
}

function scmCalling(provider, req, res){
	console.log(`SCM ${provider.key} CALLED`);
	console.log("headers:", req.headers);
	console.log("body:", req.body);
	let	queryRooms = req.query.rooms || req.query.room || "",
		rooms = queryRooms.split(/\D+/).filter(Boolean).map(Number),
		anal;
	try {
		anal = provider.analyzeIncomingData(req.headers, req.body);
	} catch (e) {
		console.log("ERROR WHILE ANALYZING HOOK MESSAGE:", e);
		return res.status(400).send('Hu?');
	}
	if (!anal) {
		console.log("scmCalling - nothing to do");
		return;
	}
	if (res) res.send('Okey');
	db.do(async function(con){
		let updated = await con.execute(
			"update scm_hook set nb_calls=nb_calls+1 where provider=$1 and repo=$2",
			[provider.key, anal.repo],
			"scm-hooks / update hook"
		);
		if (!updated.rowCount) {
			console.log("NEW HOOK");
			await con.execute(
				"insert into scm_hook (provider, repo, nb_calls) values($1,$2,1)",
				[provider.key, anal.repo],
				"scm-hooks / insert hook"
			);
		}
		let rows = await con.queryRows(
			"select room from scm_hook_room where provider=$1 and repo=$2",
			[provider.key, anal.repo],
			"scm-hooks / romm_hook"
		);
		if (!anal.content) {
			console.log("empty message not sent");
			return;
		}
		for (let row of rows) {
			if (rooms.length && rooms.indexOf(row.room)===-1) {
				console.log("Not in white list:", row.room);
				continue;
			}
			let message = await ws.botSendMessage(con, provider.bot, row.room, anal.content, anal.messageId);
			if (anal.cb) anal.cb(message);
		}
	});
}

exports.registerRoutes = function(map){
	providers.forEach(function(p){
		var route = "/"+p.key+"-webhook";
		require('../../libs/anti-csrf.js').whitelist(route);
		map('post', route, (req, res) => scmCalling(p, req, res), true, true);
	});
}

exports.registerCommands = function(cb){
	providers.forEach(function(p){
		cb({
			name: p.command,
			fun: ct => onCommand.call(this, ct, p),
			help: p.help,
			detailedHelp: function(room){
				return p.detailedHelp(config);
			}
		});
	});
}
