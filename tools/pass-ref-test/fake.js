const http=require('http');
// にせのUpstash
const db=new Map();const run=([c,k,...a])=>{c=c.toUpperCase();const h=()=>{if(!db.has(k))db.set(k,{});return db.get(k)};
 switch(c){case'GET':return db.get(k)??null;case'SET':{if(a.includes('NX')&&db.has(k))return null;db.set(k,String(a[0]));return'OK'}
 case'DEL':return db.delete(k)?1:0;case'INCR':{const v=Number(db.get(k)||0)+1;db.set(k,String(v));return v}case'EXPIRE':return db.has(k)?1:0;
 case'HGETALL':return db.has(k)?Object.entries(db.get(k)).flat():[];case'HGET':return db.get(k)?.[a[0]]??null;case'HSET':h()[a[0]]=String(a[1]);return 1;
 case'HSETNX':{const o=h();if(a[0] in o)return 0;o[a[0]]=String(a[1]);return 1}case'HINCRBY':{const o=h();o[a[0]]=String(Number(o[a[0]]||0)+a[1]);return Number(o[a[0]])}}throw Error(c)};
const body=q=>new Promise(r=>{let s='';q.on('data',d=>s+=d);q.on('end',()=>r(s))});
http.createServer(async(q,s)=>{const b=JSON.parse(await body(q)||'[]');s.setHeader('content-type','application/json');
 if(q.url==='/dump')return s.end(JSON.stringify([...db]));if(q.url==='/set'){db.get(b[0])[b[1]]=b[2];return s.end('1')}
 if(q.headers.authorization!=='Bearer t'){s.statusCode=401;return s.end('{}')}
 s.end(JSON.stringify(b.map(c=>({result:run(c)}))))}).listen(4001);
// にせのDify
let n=0,hist=[];http.createServer(async(q,s)=>{const b=await body(q);const J=o=>{s.setHeader('content-type','application/json');s.end(JSON.stringify(o))};
 if(q.url.includes('/parameters'))return J({user_input_form:[],opening_statement:'',file_upload:{image:{enabled:false}},system_parameters:{}});
 if(q.url.includes('/name'))return J({id:'c1',name:'x',inputs:{}});if(q.url.includes('/conversations'))return J({data:n?[{id:'c1',name:'x',inputs:{},introduction:''}]:[]});if(/\/messages/.test(q.url)&&!q.url.includes('chat-messages'))return J({data:hist});
 if(q.url.includes('/chat-messages')){const m=JSON.parse(b);n++;console.log('QUERY',m.query);const t=/出題スタート/.test(m.query)?'【問題】\nAがBに土地を売った。Bはどのような請求ができるか。40字程度で記述しなさい。':'## 採点結果: 14/20点\n\n**採点基準**\n- ✓ 請求の相手方 (8/8点)\n- △ 要件 (6/12点)\n\n**満点へのひと言**\n\n要件を書くと伸びます。';
 if(!m.conversation_id)hist=[];hist.push({id:'m'+n,query:m.query,answer:t,message_files:[],agent_thoughts:[],inputs:{}});
 s.setHeader('content-type','text/event-stream');const base={conversation_id:'c1',message_id:'m'+n,id:'m'+n,task_id:'t',created_at:1};
 s.write('data: '+JSON.stringify({event:'message',answer:t,...base})+'\n\n');s.write('data: '+JSON.stringify({event:'message_end',metadata:{},...base})+'\n\n');return s.end()}
 J({data:[]})}).listen(4002);
