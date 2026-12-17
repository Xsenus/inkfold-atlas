// Conservative: same normalized target silhouette/pattern collapsed even when tools differ.
export function canonical(rows){
  const n=rows.length, variants=[];
  for(let reflect=0;reflect<2;reflect++)for(let rot=0;rot<4;rot++){
    const arr=Array(n*n);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){let a=reflect?n-1-x:x,b=y;for(let k=0;k<rot;k++)[a,b]=[n-1-b,a];arr[b*n+a]=rows[y][x];}
    const names=new Map([['.','.']]);variants.push(arr.map(c=>{if(!names.has(c))names.set(c,String(names.size));return names.get(c);}).join(''));
  }return n+':'+variants.sort()[0];
}
