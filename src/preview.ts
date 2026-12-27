// One-based board coordinates, grouped by row and independent of colors/symbols.
export function describePreview(indices:readonly number[],n:number):string{
  const rows=new Map<number,number[]>();
  for(const index of [...new Set(indices)].sort((a,b)=>a-b)){
    const row=1+Math.floor(index/n),col=1+index%n;
    if(!rows.has(row))rows.set(row,[]);
    rows.get(row)!.push(col);
  }
  return [...rows].map(([r,cols])=>'строка '+r+', '+(cols.length>1?'столбцы ':'столбец ')+cols.join(', ')).join('; ');
}
