// Free check of the text route with the real reader (Poppler), inside the worker container:
//   docker cp edict-backend/scripts/check-native-route.mjs edict-backend-worker-1:/app/dist/ && docker exec -w /app edict-backend-worker-1 node /app/dist/check-native-route.mjs
// Synthetic PDF with fictitious text: pages of text, one with a signature image, one with a logo on every page, one blank.
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {pageSignals,pageTexts,routePages} from '/app/dist/document-processing/native-pages.js';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),image=await pdf.embedPng(png);
const line='Cláusula fictícia de avaliação: o contratante contrata os serviços do escritório fictício conforme as condições.';
for(let i=0;i<5;i++){
  const page=pdf.addPage([595,842]);
  page.drawImage(image,{x:40,y:790,width:80,height:30});
  if(i===4)continue;
  page.drawText(line,{x:56,y:760,size:10,font});page.drawText(line,{x:56,y:740,size:10,font});
  if(i===3)page.drawImage(image,{x:300,y:700,width:150,height:50});
}
const bytes=Buffer.from(await pdf.save()),loaded=await PDFDocument.load(bytes),started=performance.now();
const texts=await pageTexts(bytes,5,AbortSignal.timeout(30000));
const routes=routePages(texts.map((text,index)=>pageSignals(loaded,index,text)));
routes.forEach((route,index)=>console.log(`página ${index+1}: ${route.kind} (${route.reason})`));
console.log(`${Math.round(performance.now()-started)} ms`);
