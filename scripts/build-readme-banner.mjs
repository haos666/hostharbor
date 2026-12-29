// Original vector artwork. Run with node scripts/build-readme-banner.mjs.
import {readFileSync, writeFileSync} from 'node:fs'
const logo = readFileSync(new URL('../resources/branding/lockup-light.svg', import.meta.url),'utf8')
  .replace('<svg ', '<svg x="79" y="130" width="508" height="99" ')
let seed = 573
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('\n')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="376" viewBox="0 0 1440 376" role="img" aria-label="HostHarbor">
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#0a1926"/><stop offset=".62" stop-color="#194554"/><stop offset="1" stop-color="#79cdb5"/></linearGradient>
<linearGradient id="night"><stop stop-color="#0c191f"/><stop offset=".35" stop-color="#0c191f" stop-opacity=".86"/><stop offset=".68" stop-color="#0c191f" stop-opacity="0"/></linearGradient>
<linearGradient id="beam"><stop stop-color="#acffe4" stop-opacity="0"/><stop offset="1" stop-color="#bbffe3" stop-opacity=".66"/></linearGradient>
<radialGradient id="halo"><stop stop-color="#e5fff6" stop-opacity=".8"/><stop offset=".25" stop-color="#91fcd3" stop-opacity=".25"/><stop offset="1" stop-color="#82ffd4" stop-opacity="0"/></radialGradient>
<linearGradient id="sea" x2="0" y2="1"><stop stop-color="#286a70"/><stop offset="1" stop-color="#0a1d29"/></linearGradient>
<clipPath id="bounds"><rect width="1440" height="376" rx="24"/></clipPath>
</defs>
<g clip-path="url(#bounds)">
<path fill="url(#sky)" d="M0 0H1440V300H0z"/>
${repeat(99,()=>`<circle cx="${Math.floor(random()*1440)}" cy="${Math.floor(random()*210)}" r="${random()>.9?1.6:.9}" fill="#cdf4ec" opacity=".${Math.floor(random()*7)+2}"/>`)}
<path d="M1220 56a31 31 0 1 0 38 44 34 34 0 0 1-38-44" fill="#e0f5e7"/>
<path d="M410 248L600 182 643 194 683 183 745 205 826 165 910 220 960 199 1061 241 1161 209 1212 220 1306 159 1356 183 1440 120V300H410Z" fill="#28606a"/>
<path d="M405 216L556 231 681 198 719 219 760 214 813 241 878 232 957 256 1124 260 1231 228 1277 231 1368 180 1440 167V296H405Z" fill="#17424f"/>
<path d="M0 274H1440V376H0Z" fill="url(#sea)"/>
${repeat(125,()=>`<path stroke="#84d3c0" opacity=".${1+Math.floor(random()*3)}" d="M${Math.floor(440+random()*1000)} ${Math.floor(275+random()*101)}h${Math.ceil(random()*72)}"/>`)}
<path fill="#102d39" d="M1150 277l100-25 35-1 41-21 35-6 79-40v98z"/>
<path fill="#102731" d="M975 281l38-15 16-18 25-8 49-10 68 5 31 21 42 11 20 16z"/>
<path fill="#347470" d="M975 281l38-15 16-18 25-8 49-10-60 23-18 19z"/>
<path d="M1099 86L528 6V193L1099 101Z" fill="url(#beam)"/>
<circle cx="1099" cy="94" r="90" fill="url(#halo)"/>
<g stroke="#0b212d" stroke-width="4" stroke-linejoin="round">
<path d="M1074 241L1085 106H1113L1126 241Z" fill="#c4ecda"/>
<path d="M1099 112H1114L1126 241H1106Z" stroke="none" fill="#4e8888"/>
<path d="M1082 144H1116L1119 169H1080Z" stroke="none" fill="#1b4b56"/>
<path d="M1082 106V82H1116V106Z" fill="#e5fff2"/>
<path d="M1077 82L1099 66 1121 82Z" fill="#306970"/>
<path d="M1099 56V69M1072 109H1126M1075 100V109M1123 100V109M1091 130V121M1088 198V186" fill="none"/>
<path d="M1130 237V215H1171V237Z" fill="#79ac9e"/><path d="M1124 215L1150 196 1177 215Z" fill="#183841"/>
</g>
<path fill="#ffe8a9" d="M1137 221H1145V230H1137ZM1157 221H1165V230H1157Z"/>
<circle cx="1099" cy="94" r="31" fill="url(#halo)"/>
<path fill="#0b1f2c" d="M855 271H935L920 283H870Z"/>
<path fill="#afe9d4" d="M898 264L898 203 859 264Z"/><path fill="#579a97" d="M903 264V214L931 264Z"/>
<path d="M898 200V273" stroke="#132c38" stroke-width="3"/>
${repeat(16,i=>`<path stroke="#a7e5c9" stroke-width="2" opacity=".${Math.max(1,7-Math.floor(i/2))}" d="M${Math.floor(1100-random()*42)} ${288+i*5}h${Math.floor(18+random()*40)}"/>`)}
<path d="M0 262L385 184 495 224 576 233 675 260 717 279 783 291H0Z" fill="#102932"/>
<path d="M1440 295L1345 313 1307 343 1250 350 1181 376H1440Z" fill="#0a1722"/>
<path d="M0 0H1440V376H0Z" fill="url(#night)"/>
${logo}
</g></svg>\n`
writeFileSync(new URL('../docs/images/workspace/harbor.svg',import.meta.url),svg)
