export function cpfDigits(value:string|null|undefined){return (value??'').replace(/\D/g,'').slice(0,11);}
export function formatCpf(value:string|null|undefined){
 const digits=cpfDigits(value);
 return digits.slice(0,3)+(digits.length>3?'.'+digits.slice(3,6):'')+(digits.length>6?'.'+digits.slice(6,9):'')+(digits.length>9?'-'+digits.slice(9):'');
}
