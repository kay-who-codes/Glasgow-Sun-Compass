            const R = Math.PI/180, norm = x => (x%360+360)%360;
            const sin = x => Math.sin(x*R), cos = x => Math.cos(x*R);
            const atan = (y,x) => Math.atan2(y,x)/R;
            function orbit(M,e,a) {
                let E=M*R; for(let i=0;i<8;i++) E -= (E-e*Math.sin(E)-M*R)/(1-e*Math.cos(E));
                const x=a*(Math.cos(E)-e), y=a*Math.sqrt(1-e*e)*Math.sin(E);
                return [atan(y,x),Math.hypot(x,y)];
            }
            function sky(date) {
                const d=date.getTime()/86400000-10956, ob=23.4393-3.563e-7*d;
                const w=282.9404+4.70935e-5*d, Ms=norm(356.0470+.9856002585*d);
                const [vs]=orbit(Ms,.016709-1.151e-9*d,1), sl=norm(vs+w);
                const N=norm(125.1228-.0529538083*d), wm=norm(318.0634+.1643573223*d), M=norm(115.3654+13.0649929509*d);
                const [v,r]=orbit(M,.0549,60.2666), u=v+wm, i=5.1454;
                let lon=atan(sin(N)*cos(u)+cos(N)*sin(u)*cos(i),cos(N)*cos(u)-sin(N)*sin(u)*cos(i));
                let lat=Math.asin(sin(u)*sin(i))/R;
                const Lm=N+wm+M, D=Lm-(Ms+w), F=Lm-N;
                lon+=-1.274*sin(M-2*D)+.658*sin(2*D)-.186*sin(Ms)-.059*sin(2*M-2*D)-.057*sin(M-2*D+Ms)+.053*sin(M+2*D)+.046*sin(2*D-Ms)+.041*sin(M-Ms)-.035*sin(D)-.031*sin(M+Ms)-.015*sin(2*F-2*D)+.011*sin(M-4*D);
                lat+=-.173*sin(F-2*D)-.055*sin(M-F-2*D)-.046*sin(M+F-2*D)+.033*sin(F+2*D)+.017*sin(2*M+F);
                const distance=r-.58*cos(M-2*D)-.46*cos(2*D);
                const sid=norm(280.46061837+360.98564736629*(d-1.5)+LNG);
                function horizontal(l,b,dist) {
                    const x=cos(l)*cos(b), y=sin(l)*cos(b)*cos(ob)-sin(b)*sin(ob), z=sin(l)*cos(b)*sin(ob)+sin(b)*cos(ob);
                    const H=sid-atan(y,x), dec=Math.asin(z)/R;
                    const east=-cos(dec)*sin(H), north=sin(dec)*cos(LAT)-cos(dec)*cos(H)*sin(LAT);
                    let up=sin(dec)*sin(LAT)+cos(dec)*cos(H)*cos(LAT);
                    if(dist) up-=1/dist;
                    return {azimuth:norm(atan(east,north)),altitude:atan(up,Math.hypot(east,north))};
                }
                const phase=norm(lon-sl), illumination=(1-cos(lon-sl)*cos(lat))/2;
                const result={sun:horizontal(sl,0),moon:horizontal(lon,lat,distance),phase,illumination};
const elements={Mercury:[48.3313,3.24587e-5,7.0047,5e-8,29.1241,1.01444e-5,.387098,.205635,5.59e-10,168.6562,4.0923344368],Venus:[76.6799,2.4659e-5,3.3946,2.75e-8,54.891,1.38374e-5,.72333,.006773,-1.302e-9,48.0052,1.6021302244],Mars:[49.5574,2.11081e-5,1.8497,-1.78e-8,286.5016,2.92961e-5,1.523688,.093405,2.516e-9,18.6021,.5240207766],Jupiter:[100.4542,2.76854e-5,1.303,-1.557e-7,273.8777,1.64505e-5,5.20256,.048498,4.469e-9,19.895,.0830853001],Saturn:[113.6634,2.3898e-5,2.4886,-1.081e-7,339.3939,2.97661e-5,9.55475,.055546,-9.499e-9,316.967,.0334442282]};
const sr=orbit(Ms,.016709-1.151e-9*d,1)[1];
for(const [name,p] of Object.entries(elements)){const n=p[0]+p[1]*d,inc=p[2]+p[3]*d,wp=p[4]+p[5]*d;const [v,r]=orbit(norm(p[9]+p[10]*d),p[7]+p[8]*d,p[6]);const u=v+wp,x=r*(cos(n)*cos(u)-sin(n)*sin(u)*cos(inc))+sr*cos(sl),y=r*(sin(n)*cos(u)+cos(n)*sin(u)*cos(inc))+sr*sin(sl),z=r*sin(u)*sin(inc);result[name]=horizontal(atan(y,x),atan(z,Math.hypot(x,y)));}
const H=sid-37.95,dec=89.264;result.Polaris={azimuth:norm(atan(-cos(dec)*sin(H),sin(dec)*cos(LAT)-cos(dec)*cos(H)*sin(LAT))),altitude:Math.asin(sin(dec)*sin(LAT)+cos(dec)*cos(H)*cos(LAT))/R};return result;
            }
