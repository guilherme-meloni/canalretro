import https from 'node:https';
import {lookup} from 'node:dns/promises';
import ipaddr from 'ipaddr.js';

export function publicEndpoint(value:string){
  const u=new URL(value);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(u.hostname)||/\.(local|internal|localhost|lan|home|test)$/.test(u.hostname))
    throw Error('Endereço HTTPS público obrigatório.');
  return u;
}
export function permitted(address:string){
  const ip=ipaddr.process(address);
  return ip.kind()==='ipv4'&&ip.range()==='unicast'&&!address.startsWith('192.0.0.');
}
const next=new Map<string,number>();
export async function readSource(value:string):Promise<any>{
  const url=publicEndpoint(value),host=url.hostname;
  const now=Date.now(),slot=Math.max(now,next.get(host)||0);
  if(slot-now>4000)throw Error('Aguarde o limite da fonte.');
  next.set(host,slot+1100);
  await new Promise(r=>setTimeout(r,slot-now));
  const contact=process.env.CANALRETRO_SOURCE_CONTACT||'local administrator';
  return new Promise((resolve,reject)=>{
    // Only A records. The exact validated address is used for the TLS connection.
    const req=https.get(url,{family:4,agent:false,signal:AbortSignal.timeout(8000),
      lookup:(name,_,cb)=>{lookup(name,{family:4,all:true}).then(rows=>{
        if(!rows.length||rows.some(x=>!permitted(x.address)))return cb(Error('Destino bloqueado.'),'',4);
        cb(null,rows[0].address,4);
      },e=>cb(e,'',4));},
      headers:{Accept:'application/json','User-Agent':'CanalRetroStudio/6.1 ('+contact+')'}},res=>{
        const code=res.statusCode||0;
        if(code!==200){
          if(code===429||code===503)next.set(host,Date.now()+Math.max(60000,Number(res.headers['retry-after']||0)*1000||0));
          res.destroy();reject(Error('HTTP '+code));return;
        }
        let bytes=0;
        const chunks:Buffer[]=[];
        res.on('error',reject);
        res.on('data',chunk=>{
          bytes+=chunk.length;
          if(bytes>2000000){res.destroy();reject(Error('Resposta muito grande.'));return;}
          chunks.push(chunk);
        });
        res.on('end',()=>{
          try{const data=JSON.parse(Buffer.concat(chunks).toString());
            if(data?.error)throw Error();
            resolve(data);
          }catch{reject(Error('Resposta inválida.'));}
        });
      });
    req.on('error',reject);
  });
}
