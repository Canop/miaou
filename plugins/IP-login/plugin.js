
const	passport = require('passport'),
	util = require('util');

let	db,
	server,
	redirect,
	config;

function IPLoginStrategy(){
	passport.Strategy.call(this);
	this.name = "ip";
}
util.inherits(IPLoginStrategy, passport.Strategy);
IPLoginStrategy.prototype.authenticate = function(req){
	let	ipmap = config.pluginConfig["IP-login"].logins,
		username = ipmap[req.ip];
	if (!username) {
		console.log(`No login registered for IP ${req.ip}`);
		this.fail({message:`No login registered for IP ${req.ip}`});
		return;
	}
	db.do(async con => {
		let user = await con.getUserByName(username);
		if (user) return this.success(user);
		console.log(`User ${username} Not Found`);
		this.fail({message:'User Not Found'});
	});
}

exports.init = function(miaou){
	config = miaou.config;
	db = miaou.db;
	redirect = miaou.conf("pluginConfig", "IP-login", "redirect");
	server = miaou.lib("server");
	passport.use(new IPLoginStrategy);
}
exports.registerRoutes = function(map){
	map('get', '/ip-login', passport.authenticate('ip', {
		successRedirect: redirect || server.url()
	}), true, true);
}
