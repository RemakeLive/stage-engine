#version 120
varying vec2 texcoord;
uniform sampler2D colortex0;
uniform float viewWidth;
uniform float viewHeight;
void main(){
 vec3 c=texture2D(colortex0,texcoord).rgb;
 vec2 pixel=vec2(1./viewWidth,1./viewHeight);
 vec3 blur=(texture2D(colortex0,texcoord+pixel*vec2(3.,0.)).rgb+texture2D(colortex0,texcoord-pixel*vec2(3.,0.)).rgb+texture2D(colortex0,texcoord+pixel*vec2(0.,3.)).rgb+texture2D(colortex0,texcoord-pixel*vec2(0.,3.)).rgb)*.25;
 vec3 glow=max(blur-vec3(.70),vec3(0.));
 c=c*vec3(1.06,1.01,.91)+glow*.22;
 c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.10);
 float v=1.-.18*smoothstep(.2,.73,length(texcoord-.5));
 gl_FragColor=vec4(clamp(c*v,0.,1.),1.);
}
