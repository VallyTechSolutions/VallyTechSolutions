const http=require('http'),https=require('https'),dns=require('dns'),net=require('net'),ipaddr=require('ipaddr.js');
const isPublic=a=>ipaddr.isValid(a)&&ipaddr.process(a).range()==='unicast';
const blocked=()=>new Error('Public website URL only');
function lookup(host,opts,cb){dns.lookup(host,{all:true},(e,list)=>{if(e)return cb(e);if(!list.length||!list.every(x=>isPublic(x.address)))return cb(blocked());opts.all?cb(null,list):cb(null,list[0].address,list[0].family)})}
function once(url,signal){return new Promise((ok,no)=>{const host=url.hostname.replace(/^\[|\]$/g,'');
if(!['http:','https:'].includes(url.protocol)||url.port||url.username||url.password||(net.isIP(host)&&!isPublic(host)))return no(blocked());
const req=(url.protocol==='https:'?https:http).get(url,{lookup,signal,agent:false,headers:{'User-Agent':'JVFish/1.0'}},res=>{const parts=[];let n=0;
const done=()=>ok({status:res.statusCode,location:res.headers.location,body:Buffer.concat(parts).toString('utf8').slice(0,500000)});
res.on('data',d=>{parts.push(d);n+=d.length;if(n>=500000){done();req.destroy()}});res.on('end',done);res.on('error',no)});req.on('error',no)})}
async function safeFetch(input){let url=new URL(input);const signal=AbortSignal.timeout(20000);
for(let i=0;i<=5;i++){const r=await once(url,signal);if(r.status>=300&&r.status<400&&r.location){url=new URL(r.location,url);continue}return{status:r.status,url,body:r.body}}
throw new Error('Too many redirects')}
module.exports={safeFetch,isPublic};
