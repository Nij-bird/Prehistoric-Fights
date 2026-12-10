// Review signals only: never infer cheating or alter ratings from inactivity alone.
export const IDLE_REVIEW_SECONDS=20;
export function startDuelReview(names){return {elapsed:0,players:names.map(name=>({name,idle:0,longestIdle:0,distance:0,pendingDistance:0,bites:0}))}}
export function recordBite(review,name){const p=review?.players.find(p=>p.name===name);if(p){p.bites++;p.idle=0}}
export function stepDuelReview(review,dt,movements){if(!review)return;review.elapsed+=dt;for(const p of review.players){const distance=movements.get(p.name)||0;p.distance+=distance;p.pendingDistance+=distance;p.idle+=dt;if(p.pendingDistance>=.25){p.idle=0;p.pendingDistance=0}p.longestIdle=Math.max(p.longestIdle,p.idle)}}
export function finishDuelReview(review){if(!review)return null;const flagged=review.players.filter(p=>p.longestIdle+1e-6>=IDLE_REVIEW_SECONDS);if(!flagged.length)return null;return {duration:Math.round(review.elapsed*10)/10,players:review.players.map(p=>({name:p.name,longestIdle:Math.round(p.longestIdle*10)/10,distance:Math.round(p.distance*10)/10,bites:p.bites})),flagged:flagged.map(p=>p.name)}}
