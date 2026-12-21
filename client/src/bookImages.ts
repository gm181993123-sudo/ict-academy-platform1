/* Book pictures for the lesson video — extracted at build time from
   Mai's uploaded school books (the exact grade+track+term book of the
   student), mapped by book page to each unit/lesson. The white
   transparency-mask images the PDF extraction produced (a blank white
   rounded rectangle, repeated across Grade-2 lessons) and the generic
   repeated student-on-white illustration were REMOVED entirely
   (Mai, 2026-12-11 night: «شيل الصورة البيضاء اللي في الفيديو»);
   lessons left without a genuine book picture use rendered pages of
   that same lesson from the same book (the *-pN.jpg files), so every
   lesson's video still shows real pictures from its own book, mixed
   with the outside-book topic pictures in topicImages.ts. Keys:
   `${grade}:${track}:${term}:${unitOrder}:${lessonIdx}`. */
import img0 from "./assets/book/g1art1u10l1-p1.jpg";
import img1 from "./assets/book/g1art1u10l1-p2.jpg";
import img2 from "./assets/book/g1art1u10l1-p3.jpg";
import img3 from "./assets/book/g1art1u11l1-2.jpg";
import img4 from "./assets/book/g1art1u11l1-3.jpg";
import img5 from "./assets/book/g1art1u11l1-4.jpg";
import img6 from "./assets/book/g1art1u11l1-5.jpg";
import img7 from "./assets/book/g1art1u11l1-6.jpg";
import img8 from "./assets/book/g1art1u12l1-2.jpg";
import img9 from "./assets/book/g1art1u12l1-3.jpg";
import img10 from "./assets/book/g1art1u12l1-4.jpg";
import img11 from "./assets/book/g1art1u12l1-5.jpg";
import img12 from "./assets/book/g1art1u12l1-6.jpg";
import img13 from "./assets/book/g1art1u12l2-1.jpg";
import img14 from "./assets/book/g1art1u12l2-2.jpg";
import img15 from "./assets/book/g1art1u12l2-3.jpg";
import img16 from "./assets/book/g1art1u12l2-4.jpg";
import img17 from "./assets/book/g1art1u12l2-5.jpg";
import img18 from "./assets/book/g1art1u12l2-6.jpg";
import img19 from "./assets/book/g1art1u13l1-1.jpg";
import img20 from "./assets/book/g1art1u13l1-2.jpg";
import img21 from "./assets/book/g1art1u13l1-3.jpg";
import img22 from "./assets/book/g1art1u13l1-4.jpg";
import img23 from "./assets/book/g1art1u13l1-5.jpg";
import img24 from "./assets/book/g1art1u13l1-6.jpg";
import img25 from "./assets/book/g1art1u1l1-p1.jpg";
import img26 from "./assets/book/g1art1u1l1-p2.jpg";
import img27 from "./assets/book/g1art1u1l2-p1.jpg";
import img28 from "./assets/book/g1art1u1l2-p2.jpg";
import img29 from "./assets/book/g1art1u2l1-2.jpg";
import img30 from "./assets/book/g1art1u2l1-p1.jpg";
import img31 from "./assets/book/g1art1u2l2-2.jpg";
import img32 from "./assets/book/g1art1u2l2-p1.jpg";
import img33 from "./assets/book/g1art1u2l3-2.jpg";
import img34 from "./assets/book/g1art1u2l3-p1.jpg";
import img35 from "./assets/book/g1art1u3l1-p1.jpg";
import img36 from "./assets/book/g1art1u3l1-p2.jpg";
import img37 from "./assets/book/g1art1u3l2-p1.jpg";
import img38 from "./assets/book/g1art1u3l2-p2.jpg";
import img39 from "./assets/book/g1art1u4l1-p1.jpg";
import img40 from "./assets/book/g1art1u4l1-p2.jpg";
import img41 from "./assets/book/g1art1u5l1-p1.jpg";
import img42 from "./assets/book/g1art1u5l1-p2.jpg";
import img43 from "./assets/book/g1art1u5l2-p1.jpg";
import img44 from "./assets/book/g1art1u5l2-p2.jpg";
import img45 from "./assets/book/g1art1u5l3-p1.jpg";
import img46 from "./assets/book/g1art1u5l3-p2.jpg";
import img47 from "./assets/book/g1art1u6l1-p1.jpg";
import img48 from "./assets/book/g1art1u6l1-p2.jpg";
import img49 from "./assets/book/g1art1u6l2-1.jpg";
import img50 from "./assets/book/g1art1u6l2-2.jpg";
import img51 from "./assets/book/g1art1u6l2-3.jpg";
import img52 from "./assets/book/g1art1u6l2-4.jpg";
import img53 from "./assets/book/g1art1u6l2-5.jpg";
import img54 from "./assets/book/g1art1u6l2-6.jpg";
import img55 from "./assets/book/g1art1u7l1-p1.jpg";
import img56 from "./assets/book/g1art1u7l1-p2.jpg";
import img57 from "./assets/book/g1art1u8l1-p1.jpg";
import img58 from "./assets/book/g1art1u8l1-p2.jpg";
import img59 from "./assets/book/g1art1u8l2-p1.jpg";
import img60 from "./assets/book/g1art1u8l2-p2.jpg";
import img61 from "./assets/book/g1art1u8l3-p1.jpg";
import img62 from "./assets/book/g1art1u8l3-p2.jpg";
import img63 from "./assets/book/g1art1u9l1-p1.jpg";
import img64 from "./assets/book/g1art1u9l1-p2.jpg";
import img65 from "./assets/book/g1lat1u10l1-p1.jpg";
import img66 from "./assets/book/g1lat1u10l1-p2.jpg";
import img67 from "./assets/book/g1lat1u10l1-p3.jpg";
import img68 from "./assets/book/g1lat1u11l1-p1.jpg";
import img69 from "./assets/book/g1lat1u11l1-p2.jpg";
import img70 from "./assets/book/g1lat1u11l1-p3.jpg";
import img71 from "./assets/book/g1lat1u12l1-1.jpg";
import img72 from "./assets/book/g1lat1u12l1-p1.jpg";
import img73 from "./assets/book/g1lat1u12l2-1.jpg";
import img74 from "./assets/book/g1lat1u12l2-p1.jpg";
import img75 from "./assets/book/g1lat1u13l1-1.jpg";
import img76 from "./assets/book/g1lat1u13l1-2.jpg";
import img77 from "./assets/book/g1lat1u13l1-3.jpg";
import img78 from "./assets/book/g1lat1u13l1-4.jpg";
import img79 from "./assets/book/g1lat1u13l1-5.jpg";
import img80 from "./assets/book/g1lat1u1l1-1.jpg";
import img81 from "./assets/book/g1lat1u1l1-p1.jpg";
import img82 from "./assets/book/g1lat1u1l2-1.jpg";
import img83 from "./assets/book/g1lat1u1l2-p1.jpg";
import img84 from "./assets/book/g1lat1u2l1-p1.jpg";
import img85 from "./assets/book/g1lat1u2l1-p2.jpg";
import img86 from "./assets/book/g1lat1u2l1-p3.jpg";
import img87 from "./assets/book/g1lat1u2l2-p1.jpg";
import img88 from "./assets/book/g1lat1u2l2-p2.jpg";
import img89 from "./assets/book/g1lat1u2l2-p3.jpg";
import img90 from "./assets/book/g1lat1u2l3-p1.jpg";
import img91 from "./assets/book/g1lat1u2l3-p2.jpg";
import img92 from "./assets/book/g1lat1u2l3-p3.jpg";
import img93 from "./assets/book/g1lat1u3l1-p1.jpg";
import img94 from "./assets/book/g1lat1u3l1-p2.jpg";
import img95 from "./assets/book/g1lat1u3l1-p3.jpg";
import img96 from "./assets/book/g1lat1u3l2-p1.jpg";
import img97 from "./assets/book/g1lat1u3l2-p2.jpg";
import img98 from "./assets/book/g1lat1u3l2-p3.jpg";
import img99 from "./assets/book/g1lat1u4l1-p1.jpg";
import img100 from "./assets/book/g1lat1u4l1-p2.jpg";
import img101 from "./assets/book/g1lat1u4l1-p3.jpg";
import img102 from "./assets/book/g1lat1u5l1-p1.jpg";
import img103 from "./assets/book/g1lat1u5l1-p2.jpg";
import img104 from "./assets/book/g1lat1u5l2-p1.jpg";
import img105 from "./assets/book/g1lat1u5l2-p2.jpg";
import img106 from "./assets/book/g1lat1u5l3-p1.jpg";
import img107 from "./assets/book/g1lat1u5l3-p2.jpg";
import img108 from "./assets/book/g1lat1u5l3-p3.jpg";
import img109 from "./assets/book/g1lat1u6l1-1.jpg";
import img110 from "./assets/book/g1lat1u6l1-2.jpg";
import img111 from "./assets/book/g1lat1u6l1-3.jpg";
import img112 from "./assets/book/g1lat1u6l1-4.jpg";
import img113 from "./assets/book/g1lat1u6l1-5.jpg";
import img114 from "./assets/book/g1lat1u6l2-1.jpg";
import img115 from "./assets/book/g1lat1u6l2-2.jpg";
import img116 from "./assets/book/g1lat1u6l2-3.jpg";
import img117 from "./assets/book/g1lat1u7l1-p1.jpg";
import img118 from "./assets/book/g1lat1u7l1-p2.jpg";
import img119 from "./assets/book/g1lat1u7l1-p3.jpg";
import img120 from "./assets/book/g1lat1u8l1-1.jpg";
import img121 from "./assets/book/g1lat1u8l1-p1.jpg";
import img122 from "./assets/book/g1lat1u8l2-1.jpg";
import img123 from "./assets/book/g1lat1u8l2-p1.jpg";
import img124 from "./assets/book/g1lat1u8l3-1.jpg";
import img125 from "./assets/book/g1lat1u8l3-p1.jpg";
import img126 from "./assets/book/g1lat1u9l1-1.jpg";
import img127 from "./assets/book/g1lat1u9l1-p1.jpg";
import img128 from "./assets/book/g2art1u1l1-1.jpg";
import img129 from "./assets/book/g2art1u1l1-3.jpg";
import img130 from "./assets/book/g2art1u1l2-1.jpg";
import img131 from "./assets/book/g2art1u1l2-2.jpg";
import img132 from "./assets/book/g2art1u1l2-3.jpg";
import img133 from "./assets/book/g2art1u1l2-5.jpg";
import img134 from "./assets/book/g2art1u1l2-6.jpg";
import img135 from "./assets/book/g2art1u1l3-1.jpg";
import img136 from "./assets/book/g2art1u1l3-3.jpg";
import img137 from "./assets/book/g2art1u1l3-4.jpg";
import img138 from "./assets/book/g2art1u1l3-5.jpg";
import img139 from "./assets/book/g2art1u1l3-6.jpg";
import img140 from "./assets/book/g2art1u1l4-1.jpg";
import img141 from "./assets/book/g2art1u1l4-3.jpg";
import img142 from "./assets/book/g2art1u1l4-4.jpg";
import img143 from "./assets/book/g2art1u1l4-5.jpg";
import img144 from "./assets/book/g2art1u2l1-1.jpg";
import img145 from "./assets/book/g2art1u2l1-3.jpg";
import img146 from "./assets/book/g2art1u2l1-4.jpg";
import img147 from "./assets/book/g2art1u2l1-5.jpg";
import img148 from "./assets/book/g2art1u2l2-1.jpg";
import img149 from "./assets/book/g2art1u2l2-3.jpg";
import img150 from "./assets/book/g2art1u2l2-4.jpg";
import img151 from "./assets/book/g2art1u2l2-5.jpg";
import img152 from "./assets/book/g2art1u2l2-6.jpg";
import img153 from "./assets/book/g2art1u2l3-1.jpg";
import img154 from "./assets/book/g2art1u2l3-3.jpg";
import img155 from "./assets/book/g2art1u2l3-4.jpg";
import img156 from "./assets/book/g2art1u2l3-5.jpg";
import img157 from "./assets/book/g2art1u2l3-6.jpg";
import img158 from "./assets/book/g2art1u3l1-1.jpg";
import img159 from "./assets/book/g2art1u3l1-3.jpg";
import img160 from "./assets/book/g2art1u3l1-4.jpg";
import img161 from "./assets/book/g2art1u3l1-5.jpg";
import img162 from "./assets/book/g2art1u3l1-6.jpg";
import img163 from "./assets/book/g2art1u3l2-1.jpg";
import img164 from "./assets/book/g2art1u3l2-3.jpg";
import img165 from "./assets/book/g2art1u3l2-4.jpg";
import img166 from "./assets/book/g2art1u3l2-5.jpg";
import img167 from "./assets/book/g2art1u3l2-6.jpg";
import img168 from "./assets/book/g2art1u3l3-1.jpg";
import img169 from "./assets/book/g2art1u3l3-3.jpg";
import img170 from "./assets/book/g2art1u3l3-4.jpg";
import img171 from "./assets/book/g2art1u3l3-5.jpg";
import img172 from "./assets/book/g2art1u3l3-6.jpg";
import img173 from "./assets/book/g2art1u4l1-1.jpg";
import img174 from "./assets/book/g2art1u4l1-3.jpg";
import img175 from "./assets/book/g2art1u4l1-4.jpg";
import img176 from "./assets/book/g2art1u4l1-5.jpg";
import img177 from "./assets/book/g2art1u4l2-1.jpg";
import img178 from "./assets/book/g2art1u4l2-3.jpg";
import img179 from "./assets/book/g2art1u4l2-4.jpg";
import img180 from "./assets/book/g2art1u4l2-5.jpg";
import img181 from "./assets/book/g2art1u4l2-6.jpg";
import img182 from "./assets/book/g2art1u4l3-1.jpg";
import img183 from "./assets/book/g2art1u4l3-3.jpg";
import img184 from "./assets/book/g2art1u4l3-4.jpg";
import img185 from "./assets/book/g2art1u4l3-5.jpg";
import img186 from "./assets/book/g2art1u4l4-1.jpg";
import img187 from "./assets/book/g2art1u4l4-3.jpg";
import img188 from "./assets/book/g2art1u4l4-4.jpg";
import img189 from "./assets/book/g2art1u4l4-5.jpg";
import img190 from "./assets/book/g2art2u5l1-2.jpg";
import img191 from "./assets/book/g2art2u5l1-3.jpg";
import img192 from "./assets/book/g2art2u5l1-5.jpg";
import img193 from "./assets/book/g2art2u5l2-2.jpg";
import img194 from "./assets/book/g2art2u5l2-3.jpg";
import img195 from "./assets/book/g2art2u6l1-2.jpg";
import img196 from "./assets/book/g2art2u6l1-p1.jpg";
import img197 from "./assets/book/g2art2u6l2-2.jpg";
import img198 from "./assets/book/g2art2u6l2-p1.jpg";
import img199 from "./assets/book/g2art2u6l3-2.jpg";
import img200 from "./assets/book/g2art2u6l3-3.jpg";
import img201 from "./assets/book/g2art2u7l1-2.jpg";
import img202 from "./assets/book/g2art2u7l1-3.jpg";
import img203 from "./assets/book/g2art2u7l1-4.jpg";
import img204 from "./assets/book/g2art2u7l2-2.jpg";
import img205 from "./assets/book/g2art2u7l2-3.jpg";
import img206 from "./assets/book/g2art2u7l2-4.jpg";
import img207 from "./assets/book/g2art2u7l3-2.jpg";
import img208 from "./assets/book/g2art2u7l3-3.jpg";
import img209 from "./assets/book/g2art2u7l3-4.jpg";
import img210 from "./assets/book/g2lat1u1l1-1.jpg";
import img211 from "./assets/book/g2lat1u1l1-3.jpg";
import img212 from "./assets/book/g2lat1u1l1-4.jpg";
import img213 from "./assets/book/g2lat1u1l1-5.jpg";
import img214 from "./assets/book/g2lat1u1l1-6.jpg";
import img215 from "./assets/book/g2lat1u1l2-1.jpg";
import img216 from "./assets/book/g2lat1u1l2-4.jpg";
import img217 from "./assets/book/g2lat1u1l2-5.jpg";
import img218 from "./assets/book/g2lat1u1l2-6.jpg";
import img219 from "./assets/book/g2lat1u1l3-1.jpg";
import img220 from "./assets/book/g2lat1u1l3-4.jpg";
import img221 from "./assets/book/g2lat1u1l3-5.jpg";
import img222 from "./assets/book/g2lat1u1l3-6.jpg";
import img223 from "./assets/book/g2lat1u1l4-1.jpg";
import img224 from "./assets/book/g2lat1u1l4-4.jpg";
import img225 from "./assets/book/g2lat1u1l4-5.jpg";
import img226 from "./assets/book/g2lat1u1l4-6.jpg";
import img227 from "./assets/book/g2lat1u2l1-1.jpg";
import img228 from "./assets/book/g2lat1u2l1-3.jpg";
import img229 from "./assets/book/g2lat1u2l1-5.jpg";
import img230 from "./assets/book/g2lat1u2l1-6.jpg";
import img231 from "./assets/book/g2lat1u2l2-1.jpg";
import img232 from "./assets/book/g2lat1u2l2-3.jpg";
import img233 from "./assets/book/g2lat1u2l2-5.jpg";
import img234 from "./assets/book/g2lat1u2l2-6.jpg";
import img235 from "./assets/book/g2lat1u2l3-1.jpg";
import img236 from "./assets/book/g2lat1u2l3-4.jpg";
import img237 from "./assets/book/g2lat1u2l3-5.jpg";
import img238 from "./assets/book/g2lat1u2l3-6.jpg";
import img239 from "./assets/book/g2lat1u3l1-1.jpg";
import img240 from "./assets/book/g2lat1u3l1-3.jpg";
import img241 from "./assets/book/g2lat1u3l1-5.jpg";
import img242 from "./assets/book/g2lat1u3l1-6.jpg";
import img243 from "./assets/book/g2lat1u3l2-1.jpg";
import img244 from "./assets/book/g2lat1u3l2-3.jpg";
import img245 from "./assets/book/g2lat1u3l2-5.jpg";
import img246 from "./assets/book/g2lat1u3l2-6.jpg";
import img247 from "./assets/book/g2lat1u3l3-1.jpg";
import img248 from "./assets/book/g2lat1u3l3-3.jpg";
import img249 from "./assets/book/g2lat1u3l3-5.jpg";
import img250 from "./assets/book/g2lat1u3l3-6.jpg";
import img251 from "./assets/book/g2lat1u4l1-1.jpg";
import img252 from "./assets/book/g2lat1u4l1-3.jpg";
import img253 from "./assets/book/g2lat1u4l1-5.jpg";
import img254 from "./assets/book/g2lat1u4l1-6.jpg";
import img255 from "./assets/book/g2lat1u4l2-1.jpg";
import img256 from "./assets/book/g2lat1u4l2-3.jpg";
import img257 from "./assets/book/g2lat1u4l2-4.jpg";
import img258 from "./assets/book/g2lat1u4l2-5.jpg";
import img259 from "./assets/book/g2lat1u4l3-1.jpg";
import img260 from "./assets/book/g2lat1u4l3-3.jpg";
import img261 from "./assets/book/g2lat1u4l3-4.jpg";
import img262 from "./assets/book/g2lat1u4l3-5.jpg";
import img263 from "./assets/book/g2lat1u4l4-1.jpg";
import img264 from "./assets/book/g2lat1u4l4-2.jpg";
import img265 from "./assets/book/g2lat1u4l4-3.jpg";
import img266 from "./assets/book/g2lat2u5l1-2.jpg";
import img267 from "./assets/book/g2lat2u5l1-6.jpg";
import img268 from "./assets/book/g2lat2u5l2-2.jpg";
import img269 from "./assets/book/g2lat2u5l2-p1.jpg";
import img270 from "./assets/book/g2lat2u6l1-3.jpg";
import img271 from "./assets/book/g2lat2u6l1-4.jpg";
import img272 from "./assets/book/g2lat2u6l2-3.jpg";
import img273 from "./assets/book/g2lat2u6l2-p1.jpg";
import img274 from "./assets/book/g2lat2u6l3-3.jpg";
import img275 from "./assets/book/g2lat2u6l3-4.jpg";
import img276 from "./assets/book/g2lat2u7l1-3.jpg";
import img277 from "./assets/book/g2lat2u7l1-p1.jpg";
import img278 from "./assets/book/g2lat2u7l2-2.jpg";
import img279 from "./assets/book/g2lat2u7l2-p1.jpg";
import img280 from "./assets/book/g2lat2u7l3-2.jpg";
import img281 from "./assets/book/g2lat2u7l3-p1.jpg";

export const BOOK_IMAGES: Record<string, string[]> = {
  "1:arabic:1:10:1": [img0, img1, img2],
  "1:arabic:1:11:1": [img3, img4, img5, img6, img7],
  "1:arabic:1:12:1": [img8, img9, img10, img11, img12],
  "1:arabic:1:12:2": [img13, img14, img15, img16, img17, img18],
  "1:arabic:1:13:1": [img19, img20, img21, img22, img23, img24],
  "1:arabic:1:1:1": [img25, img26],
  "1:arabic:1:1:2": [img27, img28],
  "1:arabic:1:2:1": [img29, img30],
  "1:arabic:1:2:2": [img31, img32],
  "1:arabic:1:2:3": [img33, img34],
  "1:arabic:1:3:1": [img35, img36],
  "1:arabic:1:3:2": [img37, img38],
  "1:arabic:1:4:1": [img39, img40],
  "1:arabic:1:5:1": [img41, img42],
  "1:arabic:1:5:2": [img43, img44],
  "1:arabic:1:5:3": [img45, img46],
  "1:arabic:1:6:1": [img47, img48],
  "1:arabic:1:6:2": [img49, img50, img51, img52, img53, img54],
  "1:arabic:1:7:1": [img55, img56],
  "1:arabic:1:8:1": [img57, img58],
  "1:arabic:1:8:2": [img59, img60],
  "1:arabic:1:8:3": [img61, img62],
  "1:arabic:1:9:1": [img63, img64],
  "1:languages:1:10:1": [img65, img66, img67],
  "1:languages:1:11:1": [img68, img69, img70],
  "1:languages:1:12:1": [img71, img72],
  "1:languages:1:12:2": [img73, img74],
  "1:languages:1:13:1": [img75, img76, img77, img78, img79],
  "1:languages:1:1:1": [img80, img81],
  "1:languages:1:1:2": [img82, img83],
  "1:languages:1:2:1": [img84, img85, img86],
  "1:languages:1:2:2": [img87, img88, img89],
  "1:languages:1:2:3": [img90, img91, img92],
  "1:languages:1:3:1": [img93, img94, img95],
  "1:languages:1:3:2": [img96, img97, img98],
  "1:languages:1:4:1": [img99, img100, img101],
  "1:languages:1:5:1": [img102, img103],
  "1:languages:1:5:2": [img104, img105],
  "1:languages:1:5:3": [img106, img107, img108],
  "1:languages:1:6:1": [img109, img110, img111, img112, img113],
  "1:languages:1:6:2": [img114, img115, img116],
  "1:languages:1:7:1": [img117, img118, img119],
  "1:languages:1:8:1": [img120, img121],
  "1:languages:1:8:2": [img122, img123],
  "1:languages:1:8:3": [img124, img125],
  "1:languages:1:9:1": [img126, img127],
  "2:arabic:1:1:1": [img128, img129],
  "2:arabic:1:1:2": [img130, img131, img132, img133, img134],
  "2:arabic:1:1:3": [img135, img136, img137, img138, img139],
  "2:arabic:1:1:4": [img140, img141, img142, img143],
  "2:arabic:1:2:1": [img144, img145, img146, img147],
  "2:arabic:1:2:2": [img148, img149, img150, img151, img152],
  "2:arabic:1:2:3": [img153, img154, img155, img156, img157],
  "2:arabic:1:3:1": [img158, img159, img160, img161, img162],
  "2:arabic:1:3:2": [img163, img164, img165, img166, img167],
  "2:arabic:1:3:3": [img168, img169, img170, img171, img172],
  "2:arabic:1:4:1": [img173, img174, img175, img176],
  "2:arabic:1:4:2": [img177, img178, img179, img180, img181],
  "2:arabic:1:4:3": [img182, img183, img184, img185],
  "2:arabic:1:4:4": [img186, img187, img188, img189],
  "2:arabic:2:5:1": [img190, img191, img192],
  "2:arabic:2:5:2": [img193, img194],
  "2:arabic:2:6:1": [img195, img196],
  "2:arabic:2:6:2": [img197, img198],
  "2:arabic:2:6:3": [img199, img200],
  "2:arabic:2:7:1": [img201, img202, img203],
  "2:arabic:2:7:2": [img204, img205, img206],
  "2:arabic:2:7:3": [img207, img208, img209],
  "2:languages:1:1:1": [img210, img211, img212, img213, img214],
  "2:languages:1:1:2": [img215, img216, img217, img218],
  "2:languages:1:1:3": [img219, img220, img221, img222],
  "2:languages:1:1:4": [img223, img224, img225, img226],
  "2:languages:1:2:1": [img227, img228, img229, img230],
  "2:languages:1:2:2": [img231, img232, img233, img234],
  "2:languages:1:2:3": [img235, img236, img237, img238],
  "2:languages:1:3:1": [img239, img240, img241, img242],
  "2:languages:1:3:2": [img243, img244, img245, img246],
  "2:languages:1:3:3": [img247, img248, img249, img250],
  "2:languages:1:4:1": [img251, img252, img253, img254],
  "2:languages:1:4:2": [img255, img256, img257, img258],
  "2:languages:1:4:3": [img259, img260, img261, img262],
  "2:languages:1:4:4": [img263, img264, img265],
  "2:languages:2:5:1": [img266, img267],
  "2:languages:2:5:2": [img268, img269],
  "2:languages:2:6:1": [img270, img271],
  "2:languages:2:6:2": [img272, img273],
  "2:languages:2:6:3": [img274, img275],
  "2:languages:2:7:1": [img276, img277],
  "2:languages:2:7:2": [img278, img279],
  "2:languages:2:7:3": [img280, img281],
};
