/**
 * Universal catalog of the files the office receives (client folders and chat attachments): the same rules for the
 * folder upload and for the Sophia. Each type says what it is and how the treatment handles it:
 * - treat: joined, split, rotated and named as PDF (PDF, JPG, PNG);
 * - convert: an image format turned into PNG first and then treated (WEBP, HEIC, TIFF...); if it cannot be read, kept;
 * - keep: stored as it is, with a title (Word, Excel, audio, video, archives...).
 * A type outside the catalog is refused and named to the person. Executables, scripts, macro-enabled Office files,
 * web pages, SVG and private keys are deliberately left out.
 * Mirrored in edict-desktop-app/shared/client-documents.ts (CLIENT_FILE_EXTENSIONS).
 */
export type FileFamily='pdf'|'image'|'document'|'spreadsheet'|'presentation'|'text'|'email'|'audio'|'video'|'archive'|'design'|'signature';
export type FileHandling='treat'|'convert'|'keep';
export interface FileType {mime:string;family:FileFamily;handling:FileHandling;label:string}

const type=(mime:string,family:FileFamily,handling:FileHandling,label:string):FileType=>({mime,family,handling,label});
export const fileTypes:Record<string,FileType>={
 // PDF and images that go straight into the treatment.
 pdf:type('application/pdf','pdf','treat','PDF'),
 jpg:type('image/jpeg','image','treat','Imagem JPEG'),jpeg:type('image/jpeg','image','treat','Imagem JPEG'),jfif:type('image/jpeg','image','treat','Imagem JPEG'),
 png:type('image/png','image','treat','Imagem PNG'),
 // Images converted to PNG before the treatment (phones, scanners, messaging apps).
 webp:type('image/webp','image','convert','Imagem WEBP'),heic:type('image/heic','image','convert','Imagem HEIC'),heif:type('image/heif','image','convert','Imagem HEIF'),
 avif:type('image/avif','image','convert','Imagem AVIF'),tif:type('image/tiff','image','convert','Imagem TIFF'),tiff:type('image/tiff','image','convert','Imagem TIFF'),
 bmp:type('image/bmp','image','convert','Imagem BMP'),gif:type('image/gif','image','convert','Imagem GIF'),
 // Camera and design files: kept as they are.
 dng:type('image/x-adobe-dng','image','keep','Foto RAW'),cr2:type('image/x-canon-cr2','image','keep','Foto RAW'),nef:type('image/x-nikon-nef','image','keep','Foto RAW'),arw:type('image/x-sony-arw','image','keep','Foto RAW'),
 psd:type('image/vnd.adobe.photoshop','design','keep','Photoshop'),ai:type('application/postscript','design','keep','Illustrator'),eps:type('application/postscript','design','keep','EPS'),
 cdr:type('application/vnd.corel-draw','design','keep','CorelDRAW'),dwg:type('image/vnd.dwg','design','keep','Desenho CAD'),dxf:type('image/vnd.dxf','design','keep','Desenho CAD'),
 // Text documents.
 doc:type('application/msword','document','keep','Word'),docx:type('application/vnd.openxmlformats-officedocument.wordprocessingml.document','document','keep','Word'),
 dot:type('application/msword','document','keep','Modelo do Word'),dotx:type('application/vnd.openxmlformats-officedocument.wordprocessingml.template','document','keep','Modelo do Word'),
 odt:type('application/vnd.oasis.opendocument.text','document','keep','Documento ODT'),ott:type('application/vnd.oasis.opendocument.text-template','document','keep','Modelo ODT'),
 rtf:type('application/rtf','document','keep','Documento RTF'),pages:type('application/vnd.apple.pages','document','keep','Pages'),wpd:type('application/vnd.wordperfect','document','keep','WordPerfect'),
 xps:type('application/vnd.ms-xpsdocument','document','keep','XPS'),oxps:type('application/oxps','document','keep','XPS'),epub:type('application/epub+zip','document','keep','EPUB'),
 // Spreadsheets.
 xls:type('application/vnd.ms-excel','spreadsheet','keep','Excel'),xlsx:type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','spreadsheet','keep','Excel'),
 xlsb:type('application/vnd.ms-excel.sheet.binary.macroenabled.12','spreadsheet','keep','Excel binário'),xltx:type('application/vnd.openxmlformats-officedocument.spreadsheetml.template','spreadsheet','keep','Modelo do Excel'),
 ods:type('application/vnd.oasis.opendocument.spreadsheet','spreadsheet','keep','Planilha ODS'),numbers:type('application/vnd.apple.numbers','spreadsheet','keep','Numbers'),
 csv:type('text/csv','spreadsheet','keep','CSV'),tsv:type('text/tab-separated-values','spreadsheet','keep','TSV'),
 // Presentations.
 ppt:type('application/vnd.ms-powerpoint','presentation','keep','PowerPoint'),pptx:type('application/vnd.openxmlformats-officedocument.presentationml.presentation','presentation','keep','PowerPoint'),
 pps:type('application/vnd.ms-powerpoint','presentation','keep','PowerPoint'),ppsx:type('application/vnd.openxmlformats-officedocument.presentationml.slideshow','presentation','keep','PowerPoint'),
 odp:type('application/vnd.oasis.opendocument.presentation','presentation','keep','Apresentação ODP'),key:type('application/vnd.apple.keynote','presentation','keep','Keynote'),
 // Plain text and structured data (statements, invoices, exports).
 txt:type('text/plain','text','keep','Texto'),md:type('text/markdown','text','keep','Markdown'),log:type('text/plain','text','keep','Registro'),
 json:type('application/json','text','keep','JSON'),xml:type('application/xml','text','keep','XML'),ofx:type('application/x-ofx','text','keep','Extrato OFX'),
 ics:type('text/calendar','text','keep','Calendário'),vcf:type('text/vcard','text','keep','Contato'),
 // E-mails.
 eml:type('message/rfc822','email','keep','E-mail'),msg:type('application/vnd.ms-outlook','email','keep','E-mail do Outlook'),
 // Digital signatures and certificates (public parts only).
 p7s:type('application/pkcs7-signature','signature','keep','Assinatura digital'),p7m:type('application/pkcs7-mime','signature','keep','Documento assinado'),
 cer:type('application/pkix-cert','signature','keep','Certificado'),crt:type('application/x-x509-ca-cert','signature','keep','Certificado'),
 // Audio (WhatsApp voice notes, recordings, calls).
 mp3:type('audio/mpeg','audio','keep','Áudio MP3'),m4a:type('audio/mp4','audio','keep','Áudio M4A'),wav:type('audio/wav','audio','keep','Áudio WAV'),
 ogg:type('audio/ogg','audio','keep','Áudio OGG'),oga:type('audio/ogg','audio','keep','Áudio OGG'),opus:type('audio/opus','audio','keep','Áudio OPUS'),
 aac:type('audio/aac','audio','keep','Áudio AAC'),amr:type('audio/amr','audio','keep','Áudio AMR'),wma:type('audio/x-ms-wma','audio','keep','Áudio WMA'),
 flac:type('audio/flac','audio','keep','Áudio FLAC'),aif:type('audio/aiff','audio','keep','Áudio AIFF'),aiff:type('audio/aiff','audio','keep','Áudio AIFF'),
 caf:type('audio/x-caf','audio','keep','Áudio CAF'),'3ga':type('audio/3gpp','audio','keep','Áudio 3GA'),
 // Video.
 mp4:type('video/mp4','video','keep','Vídeo MP4'),m4v:type('video/x-m4v','video','keep','Vídeo M4V'),mov:type('video/quicktime','video','keep','Vídeo MOV'),
 webm:type('video/webm','video','keep','Vídeo WEBM'),avi:type('video/x-msvideo','video','keep','Vídeo AVI'),mkv:type('video/x-matroska','video','keep','Vídeo MKV'),
 '3gp':type('video/3gpp','video','keep','Vídeo 3GP'),wmv:type('video/x-ms-wmv','video','keep','Vídeo WMV'),flv:type('video/x-flv','video','keep','Vídeo FLV'),
 mpg:type('video/mpeg','video','keep','Vídeo MPEG'),mpeg:type('video/mpeg','video','keep','Vídeo MPEG'),mts:type('video/mp2t','video','keep','Vídeo MTS'),
 m2ts:type('video/mp2t','video','keep','Vídeo M2TS'),ts:type('video/mp2t','video','keep','Vídeo TS'),
 // Compressed archives.
 zip:type('application/zip','archive','keep','Arquivo ZIP'),rar:type('application/vnd.rar','archive','keep','Arquivo RAR'),'7z':type('application/x-7z-compressed','archive','keep','Arquivo 7Z'),
 tar:type('application/x-tar','archive','keep','Arquivo TAR'),gz:type('application/gzip','archive','keep','Arquivo GZ'),tgz:type('application/gzip','archive','keep','Arquivo TGZ'),
 bz2:type('application/x-bzip2','archive','keep','Arquivo BZ2'),xz:type('application/x-xz','archive','keep','Arquivo XZ'),
};

/** Accepted types as extension → MIME, for storage and downloads. */
export const clientFileTypes:Record<string,string>=Object.fromEntries(Object.entries(fileTypes).map(([extension,item])=>[extension,item.mime]));
/** The extension of a file name, lower case, or '' when it has none. */
export function fileExtension(name:string){const parts=name.toLowerCase().split('.');return parts.length>1?parts.at(-1)!:'';}
/** What the catalog knows about a file by its name; null for types outside the catalog. */
export function fileTypeOf(name:string):(FileType&{extension:string})|null{
 const extension=fileExtension(name),item=fileTypes[extension];
 return item?{...item,extension}:null;
}
/** The message for a type outside the catalog, naming it so the person knows what was refused. */
export function unsupportedTypeMessage(name:string){
 const extension=fileExtension(name);
 return extension?`O tipo .${extension} (${name}) não está na lista de arquivos aceitos.`:`${name} não tem extensão, e o tipo não pode ser identificado.`;
}
