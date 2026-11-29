// the github-identity plugin lets user prove what GitHub user
// they are in Miaou
let	config,
	request = require('request');

exports.name = "GitHub";

function gistText(user){
	return "I am the Miaou user with id "+user.id+" and name \""+user.name+"\" on "+config.server;
}

// returns a promise resolved with the body
function fetch(url){
	console.log('querying', url);
	return new Promise(function(resolve, reject){
		request({ url:url, headers:{'User-Agent': 'Canop/miaou'} }, function(error, res, body){
			if (error || res.statusCode!==200) {
				console.log("Error:", error);
				console.log("statusCode:", res && res.statusCode);
				console.log("body:", body);
				return reject(new Error('Error in querying github.com'));
			}
			resolve(body);
		});
	});
}

// returns a promise
// updates and provides in resolution the pluginPlayerInfos if successful, else throws an error
async function createProfile(user, ppi, vals){
	let m = vals.gist_url.match(/([a-z0-9]{10,})\/?$/);
	if (!m) throw "gist ID not found in URL";
	let	g = JSON.parse(await fetch(`https://api.github.com/gists/${m[1]}`)),
		filenames = Object.keys(g.files);
	console.log(g);
	if (filenames.length!==1) throw new Error('Gist must contain exactly one file');
	if (!g.owner || !g.owner.html_url || !g.owner.login || !g.owner.id) {
		throw new Error('Missing owner info');
	}
	if (g.public !== true) throw new Error("Gist isn't public");
	let body = await fetch(g.files[filenames[0]].raw_url);
	if (body.trim()!==gistText(user)) throw new Error('Wrong text in gist');
	ppi.id = g.owner.id;
	ppi.login = g.owner.login;
	ppi.avatar = g.owner.avatar_url;
	ppi.url = g.owner.html_url;
	return ppi;
}

// returns the HTML of the profile
// or undefined if there's no profile
function renderProfile(ppi){
	if (!ppi.id) {
		return '<i class=error>profil invalide</i>';
	}
	return	`<div style="background:white;padding:2px;min-height:30px;line-height:30px;color:black;">
		<img align=left style="max-width:30px;max-height:30px; margin-right:10px;" src="${ppi.avatar}">
		<a target=_blank style="color:black" href="${ppi.url}">${ppi.login}</a>
		</div>`;
}

function describeProfileCreation(user){
	return [
		"to validate you're the owner of a GitHub account,"
		+ " please <a href=https://gist.github.com/ target=_blank>create a public gist</a> with the following :",
		"<code>"+gistText(user)+"</code>",
	].join('<br>');
}

exports.externalProfile = {
	creation: {
		fields: [
			{ name:'gist_url', label:'Gist URL', type:'url' }
		],
		describe: describeProfileCreation,
		create: createProfile
	},
	rendering: {
		render: renderProfile
	},
	avatarUrl: function(ppi){
		return ppi.avatar;
	}

}


exports.init = function(miaou){
	config = miaou.config;
}
