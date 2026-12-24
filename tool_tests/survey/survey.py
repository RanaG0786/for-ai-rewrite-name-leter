import fitz,glob,hashlib,re,json,os,multiprocessing as mp,signal
fitz.TOOLS.mupdf_display_errors(False)
MAKERS={'Texas Instruments':r'texas instruments|ti\.com','STMicroelectronics':r'stmicroelectronics|\bst\.com','onsemi / Fairchild':r'onsemi|on semiconductor|fairchild','NXP / Philips':r'\bnxp\b|philips semiconductors','Vishay':r'\bvishay\b','Toshiba':r'\btoshiba\b','Sanken':r'\bsanken\b','Analog Devices':r'analog devices|linear technology|maxim integrated','Infineon / IR':r'\binfineon\b|international rectifier','Nexperia':r'\bnexperia\b','Diodes Inc':r'diodes incorporated','Microchip / Atmel':r'\bmicrochip technology|\batmel\b','Renesas / NEC':r'\brenesas\b|nec electronics','Rohm':r'\brohm\b','Panasonic':r'\bpanasonic\b','Sanyo':r'\bsanyo\b','Sony':r'sony corporation|sony semiconductor','Yamaha':r'yamaha corporation|yamaha lsi','Nichicon':r'\bnichicon\b','Murata':r'\bmurata\b','TDK':r'\btdk\b','Bourns':r'\bbourns\b','Alps':r'alps electric|alpsalpine','Omron':r'\bomron\b','Amphenol':r'\bamphenol\b','Molex':r'\bmolex\b','Neutrik':r'\bneutrik\b'}
# first match wins, tested on file name plus the first two pages
CATS=[('audio power amplifier IC',r'audio (power )?amplifier.{0,80}(watt|\bw\b)|\btda\d{4}|\blm(3886|1875|3875|4780)\b|\bla44\d\d\b|class[- ]d audio'),
('audio preamp / tone / volume IC',r'audio preamplifier|tone control|electronic volume|\bpt2\d{3}\b|audio processor'),
('operational amplifier',r'operational amplifier|op[- ]?amps?\b'),
('voltage regulator',r'voltage regulator|low[- ]dropout|\bldo\b|switching regulator|buck converter|dc[-/ ]dc converter|boost converter'),
('power transistor / MOSFET',r'power (mosfet|transistor)|\bmosfet\b|darlington'),
('small-signal transistor',r'(npn|pnp).{0,60}transistor|\bjfet\b|general purpose transistor'),
('diode / rectifier',r'rectifier|zener|schottky|switching diode|\btvs\b'),
('vacuum tube schematic',r'\b(12ax7|el34|6l6|el84|ecc8\d|6v6|kt88)\b'),
('relay / switch / connector',r'\brelay\b|\bswitch\b|connector|terminal block'),
('capacitor',r'capacitors?\b'),('resistor / potentiometer',r'resistors?\b|potentiometer'),('inductor / transformer',r'inductor|transformer|ferrite'),
('optocoupler / LED / display',r'optocoupler|photocoupler|\bled\b|\blcd\b|oled'),
('logic IC',r'\b74[a-z]{0,4}\d{2,4}\b|\bcd4\d{3}\b|flip[- ]flop|logic gate|multiplexer|shift register'),
('microcontroller / digital',r'microcontroller|\bmcu\b|microprocessor|fpga|eeprom|flash memory'),
('sensor',r'sensor|accelerometer|thermistor')]
FEAT={'absolute maximum ratings':r'absolute maximum','safe operating area':r'safe operating area|\bsoa\b|safe area','power derating / thermal resistance':r'derating|thermal resistance|r ?θ ?j|rth\(?j','distortion figures':r'\bthd\b|harmonic distortion','noise figures':r'noise voltage|input noise|noise figure|signal[- ]to[- ]noise','frequency response':r'frequency response|frequency characteristics|gain[- ]bandwidth','typical application circuit':r'application (circuit|information|schematic)|typical application','test circuit':r'test circuit|measurement circuit','layout guidance':r'layout (guidelines|considerations|example)|pcb layout','stability / Zobel / compensation':r'zobel|boucherot|phase margin|compensation capacitor|stability','short-circuit / thermal protection':r'short[- ]circuit protection|thermal shutdown|overcurrent protection','muting / turn-on thump':r'\bmute\b|muting|pop noise|turn[- ]on (pop|thump)|anti[- ]pop','ESD rating':r'\besd\b','SPICE model mentioned':r'spice model|pspice'}
AUDIO=r'\baudio\b|loudspeaker|speaker|hi[- ]?fi|headphone|microphone|amplifier'
class T(Exception): pass
def alarm(*a): raise T()
signal.signal(signal.SIGALRM,alarm)
def one(p):
    rec={'path':p[2:],'bytes':os.path.getsize(p)}
    try:
        signal.alarm(25)
        d=fitz.open(p); rec['pages']=d.page_count
        head='';full=[]
        for i,pg in enumerate(d):
            if i>=60: break
            t=pg.get_text(); full.append(t)
            if i<2: head+=t
        full=' '.join(full).lower(); name=os.path.basename(p).lower().replace('_',' ')
        hay=name+' '+head.lower()[:5000]
        rec['chars']=len(full)
        rec['makers']=[m for m,r in MAKERS.items() if re.search(r,full[:8000]+full[-4000:])]
        rec['cat']=next((c for c,r in CATS if re.search(r,name)),None) or next((c for c,r in CATS if re.search(r,hay,re.S)),'other')
        rec['feat']=[f for f,r in FEAT.items() if re.search(r,full)]
        rec['audio']=bool(re.search(AUDIO,hay))
        rec['service']=bool(re.search(r'service manual|service guide',hay))
        rec['schematic']=p.startswith('c/a-wai') or bool(re.search(r'schematic diagram',full[:20000]))
    except Exception as e: rec['error']=type(e).__name__
    finally: signal.alarm(0)
    return rec
if __name__=='__main__':
    seen={}
    for p in sorted(glob.glob('c/**/*.[pP][dD][fF]',recursive=True)):
        seen.setdefault(hashlib.md5(open(p,'rb').read()).hexdigest(),p)
    with mp.Pool(2) as pool: recs=pool.map(one,list(seen.values()),chunksize=4)
    json.dump(recs,open('records.json','w'))
    print(len(recs))
