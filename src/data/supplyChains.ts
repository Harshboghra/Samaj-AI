export type ChainKey = 'agriculture'|'technology'|'automotive'|'healthcare'|'textile'|'energy'|'construction'|'retail'
export type ChainStage = {name:string;description:string}
export type ChainMap = {key:ChainKey;title:string;icon:string;stages:ChainStage[]}
export const chains:ChainMap[]=[
{key:'agriculture',title:'ખેતી અને ફૂડ ચેઈન',icon:'🌾',stages:[{name:'બિયારણ અને ખાતર',description:'ઇનપુટ સપ્લાય'},{name:'ખેતી',description:'ઉત્પાદન અને પાક'},{name:'પ્રોસેસિંગ',description:'સફાઈ અને પેકિંગ'},{name:'ટ્રાન્સપોર્ટ',description:'કોલ્ડ ચેઈન અને માલવહન'},{name:'દુકાન',description:'જથ્થાબંધ અને રિટેલ'},{name:'ગ્રાહક',description:'ખોરાક અને ભાવ'}]},
{key:'technology',title:'ટેકનોલોજી અને ઈલેક્ટ્રોનિક્સ',icon:'📱',stages:[{name:'કાચો માલ',description:'ખનિજ અને ધાતુઓ'},{name:'કમ્પોનન્ટ',description:'ડિસ્પ્લે, બેટરી, સેન્સર'},{name:'ચિપ ડિઝાઇન/ફેબ',description:'સેમિકન્ડક્ટર સપ્લાય'},{name:'એસેમ્બલી',description:'ફોન અથવા કમ્પ્યુટર નિર્માણ'},{name:'સોફ્ટવેર/AI',description:'OS, એપ અને અપડેટ'},{name:'લોજિસ્ટિક્સ',description:'આયાત અને વિતરણ'},{name:'રિટેલ અને તમે',description:'કિંમત, રિપેર અને વપરાશ'}]},
{key:'automotive',title:'કાર, બાઇક અને ટ્રેક્ટર',icon:'🚗',stages:[{name:'ધાતુ અને ઊર્જા',description:'સ્ટીલ, એલ્યુમિનિયમ, ફ્યુઅલ'},{name:'પાર્ટ્સ',description:'ટાયર, ઇલેક્ટ્રોનિક્સ, બેટરી'},{name:'એસેમ્બલી',description:'વાહન ઉત્પાદન'},{name:'લોજિસ્ટિક્સ',description:'ડીલર સુધી ડિલિવરી'},{name:'સર્વિસ',description:'સ્પેર પાર્ટ્સ અને મરામત'},{name:'ડ્રાઇવર',description:'ખર્ચ અને ઉપલબ્ધતા'}]},
{key:'healthcare',title:'દવાઓ અને હેલ્થકેર',icon:'💊',stages:[{name:'કાચી સામગ્રી',description:'કેમિકલ, ઘટકો'},{name:'રિસર્ચ અને ટેસ્ટ',description:'વિકાસ અને સલામતી'},{name:'ફેક્ટરી',description:'દવાઓ/ઉપકરણોનું નિર્માણ'},{name:'નિયમન',description:'મંજૂરી અને ગુણવત્તા'},{name:'વિતરણ',description:'હોસ્પિટલ અને ફાર્મસી'},{name:'દર્દી',description:'ઉપલબ્ધતા અને સારવાર ખર્ચ'}]},
{key:'textile',title:'કપાસથી ફેશન સુધી',icon:'🧵',stages:[{name:'કપાસ',description:'ખેડૂત અને ફાઇબર'},{name:'સૂત',description:'સ્પિનિંગ મિલ'},{name:'કાપડ',description:'વીવિંગ અને ડાઇંગ'},{name:'ગાર્ડમેન્ટ',description:'સિલાઈ અને ડિઝાઇન'},{name:'બ્રાન્ડ/રિટેલ',description:'વિતરણ અને વેચાણ'},{name:'ગ્રાહક',description:'કપડાની કિંમત'}]},
{key:'energy',title:'એનર્જી અને ફ્યુઅલ',icon:'⚡',stages:[{name:'ઊર્જા સ્રોત',description:'તેલ, ગેસ, કોલસો, રિન્યુએબલ'},{name:'પ્રોસેસિંગ',description:'રિફાઇનિંગ/જનરેશન'},{name:'ગ્રિડ/પાઇપલાઇન',description:'ટ્રાન્સમિશન'},{name:'ઉદ્યોગ/ટ્રાન્સપોર્ટ',description:'વીજળી અને ઇંધણ ખર્ચ'},{name:'ગ્રાહક',description:'બિલ અને ભાવ'}]},
{key:'construction',title:'કન્સ્ટ્રક્શન અને ઇન્ફ્રાસ્ટ્રક્ચર',icon:'🏗️',stages:[{name:'ખાણ',description:'ચૂનાનો પથ્થર, આયર્ન ઓર'},{name:'સિમેન્ટ/સ્ટીલ',description:'મટિરિયલ્સ ફેક્ટરી'},{name:'સપ્લાય',description:'પરિવહન અને ડિસ્ટ્રિબ્યુટર'},{name:'સાઇટ',description:'કોન્ટ્રાક્ટર અને મજૂરી'},{name:'મકાન/રસ્તા',description:'પ્રોજેક્ટ ખર્ચ અને સમય'}]},
{key:'retail',title:'ઈ-કોમર્સ અને રિટેલ',icon:'🛒',stages:[{name:'ઉત્પાદક',description:'પ્રોડક્ટ બનાવનાર'},{name:'વેરહાઉસ',description:'ઇન્વેન્ટરી'},{name:'પ્લેટફોર્મ',description:'ઓર્ડર અને પેમેન્ટ'},{name:'લોજિસ્ટિક્સ',description:'પેકેજ અને છેલ્લી માઇલ'},{name:'ગ્રાહક',description:'ડિલિવરી, ભાવ અને રિટર્ન'}]}
]
export function chainFor(category:string,articleTitle=''):ChainMap{
 const t=(category+' '+articleTitle).toLowerCase()
 if(/farm|food|agri|crop|ખેતી|ખાદ્ય/.test(t))return chains[0]
 if(/car|vehicle|automotive|truck|tractor|ev |બાઇક/.test(t))return chains[2]
 if(/health|pharma|medicine|drug|hospital/.test(t))return chains[3]
 if(/textile|cotton|fashion|garment/.test(t))return chains[4]
 if(/oil|fuel|energy|electricity|solar|gas/.test(t))return chains[5]
 if(/construction|cement|steel|infrastructure|housing/.test(t))return chains[6]
 if(/retail|ecommerce|amazon|delivery|flipkart/.test(t))return chains[7]
 return chains[1]
}
