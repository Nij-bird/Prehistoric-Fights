import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const appRoot=dirname(fileURLToPath(import.meta.url));
function readJSON(path){try{return JSON.parse(readFileSync(path,'utf8'))}catch{return null}}
function validRelease(value){return value&&typeof value.id==='string'&&value.id.length>0&&value.id.length<=100&&typeof value.message==='string'&&value.message.trim().length>0}
export function readRelease(root=appRoot){for(const path of [join(root,'public/release.json'),join(root,'release-notes.json')]){const value=readJSON(path);if(validRelease(value))return {id:value.id,message:value.message.trim().slice(0,220)}}return {id:'development',message:'Updated the game.'}}
export function buildRelease(root=appRoot,env=process.env){const git=args=>{try{return execFileSync('git',args,{cwd:root,encoding:'utf8',timeout:2000,stdio:['ignore','pipe','ignore']}).trim()}catch{return ''}};const fallback=readRelease(root),commit=env.RENDER_GIT_COMMIT||git(['rev-parse','HEAD']),subject=env.GAME_UPDATE_MESSAGE||git(['log','-1','--format=%s']);const release={id:(commit||fallback.id).slice(0,100),message:(subject||fallback.message).trim().slice(0,220)};mkdirSync(join(root,'public'),{recursive:true});writeFileSync(join(root,'public/release.json'),JSON.stringify(release,null,2)+'\n');return release}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))buildRelease();
