/**
 * How the viewer sizes a PDF page or an image. The scale is always relative to the real size (100% is the document at its
 * real size on screen), as in PDF readers. A fit mode recomputes it whenever the window changes; + and − leave the mode for
 * a scale of their own.
 */
export type FitMode='auto'|'actual'|'page'|'width';
export type Fit={mode:FitMode}|{mode:'custom';scale:number};
export const fitLabels:Record<FitMode,string>={auto:'Zoom automático',actual:'Tamanho real',page:'Ajustar à janela',width:'Largura da página'};
export const DEFAULT_FIT:Fit={mode:'width'};
const ZOOMS=[0.25,0.5,0.75,1,1.25,1.5,2,3,4];
export const MIN_SCALE=ZOOMS[0]!,MAX_SCALE=ZOOMS.at(-1)!;
/** Space kept around the page inside the scroll area (its padding). */
const GUTTER=48;
/** Automatic zoom never enlarges a page beyond this much of its real size (as PDF readers do). */
const AUTO_LIMIT=1.25;

/** Scale of the content (natural size in CSS px) in a view of the given size, for the fit chosen. */
export function fitScale(fit:Fit,view:{width:number;height:number},content:{width:number;height:number}):number{
 if(fit.mode==='custom')return fit.scale;
 if(fit.mode==='actual'||!content.width||!content.height||view.width<1)return 1;
 const byWidth=Math.max(view.width-GUTTER,100)/content.width,byPage=Math.min(byWidth,Math.max(view.height-GUTTER,100)/content.height);
 if(fit.mode==='width')return byWidth;
 if(fit.mode==='page')return byPage;
 // A portrait page fits the width up to the limit; a landscape one fits whole in the window.
 return content.width>content.height?byPage:Math.min(byWidth,AUTO_LIMIT);
}
/** The next zoom step from the scale shown, up or down. */
export function stepScale(current:number,direction:1|-1):number{
 return direction>0?ZOOMS.find(value=>value>current+0.001)??MAX_SCALE:[...ZOOMS].reverse().find(value=>value<current-0.001)??MIN_SCALE;
}
