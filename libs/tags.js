"use strict";

var	db;

exports.configure = function(miaou){
	db = miaou.db;
	return this;
}

exports.appGetJsonTag = function(req, res){
	res.setHeader("Cache-Control", "public, max-age=120"); // 2 minutes
	db.do(async function(con){
		let tag = await con.getTag(req.query.name);
		res.json({tag});
	}, function(err){
		res.json({error: err.toString()});
	});
}

exports.appGetJsonTags = function(req, res){
	db.do(async function(con){
		res.json(await con.searchTags(req.query.pattern));
	}, function(err){
		res.json({error: err.toString()});
	});
}

