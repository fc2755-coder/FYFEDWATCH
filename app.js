/* ============ 美联储政策跟踪 · 图表逻辑 ============ */
(function(){
var F=window.FED, C=window.CME;
var INK='#14161a',GRAY='#98a0ad';
var B1='#1f3a93',B2='#5a7fc4',B3='#b9c9e6',B4='#e6ecf7',BD='#14294f';
var RED='#c0392b',GREEN='#1e8449',AMBER='#b7791f',TEAL='#0e7490';
var AX={color:GRAY,fontSize:10.5};
var SP={lineStyle:{color:'#eef0f3'}};
var TT={backgroundColor:'rgba(20,22,26,.92)',borderWidth:0,textStyle:{color:'#fff',fontSize:12}};
function mk(id,opt){var el=document.getElementById(id);if(!el)return;var c=echarts.init(el);c.setOption(opt);
  window.addEventListener('resize',function(){c.resize();});return c;}

/* ===== 1.1 CME 概率分布热力图 =====
   配色：蓝色 = 该次会议政策利率大概率的目标区间；其余白底灰字
   注：heatmap 的 label.color 不支持回调，须逐格写入 itemStyle */
var CME_MAX_BG='#bfe3f5', CME_MAX_FG='#0b3d5c';   // 浅蓝 = 大概率目标
var CME_LOW_BG='#ffffff', CME_LOW_FG='#9aa1ac';   // 白底灰字
var hd=[];
C.meetings.forEach(function(m,i){
  var top=Math.max.apply(null,C.prob[i]);
  C.ranges.forEach(function(r,j){
    var v=C.prob[i][j];
    var isMax=(v===top&&v>0);
    hd.push({value:[j,i,v],
      itemStyle:{color:isMax?CME_MAX_BG:CME_LOW_BG,
                 borderColor:'#e3e6ea',borderWidth:1},
      label:{color:isMax?CME_MAX_FG:CME_LOW_FG,
             fontWeight:isMax?'bold':'normal',
             formatter:v>0?v.toFixed(1)+'%':'0.0%'}});
  });
});
mk('c_cme',{grid:{left:86,right:16,top:30,bottom:56},
  tooltip:Object.assign({position:'top',formatter:function(p){
    return C.meetings[p.value[1]]+' 会议<br>利率区间 <b>'+C.ranges[p.value[0]]+'</b><br>概率 <b>'+p.value[2]+'%</b>';}},TT),
  xAxis:{type:'category',data:C.ranges,position:'top',
    axisLabel:{color:'#5a6170',fontSize:11},axisLine:{show:false},axisTick:{show:false},splitArea:{show:false}},
  yAxis:{type:'category',data:C.meetings,
    axisLabel:{color:'#5a6170',fontSize:11.5},axisLine:{show:false},axisTick:{show:false}},
  series:[{name:'概率',type:'heatmap',data:hd,
    label:{show:true,fontSize:11},
    emphasis:{itemStyle:{borderColor:INK,borderWidth:2.5}}}]});

/* ===== 1.1 CME 累计加息路径 ===== */
var PEAK_I=C.cum.indexOf(Math.max.apply(null,C.cum));
var LAST_I=C.cum.length-1;
mk('c_cumpath',{grid:{left:48,right:20,top:30,bottom:30},
  tooltip:Object.assign({trigger:'axis',formatter:function(p){
    return C.meetings[p[0].dataIndex]+' 会议<br>期望利率 <b>'+C.expected[p[0].dataIndex]+'%</b><br>累计隐含加息 <b>+'+p[0].value+'bp</b>';}},TT),
  xAxis:{type:'category',data:C.meetings,axisLabel:{color:'#5a6170',fontSize:11},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',axisLabel:{color:GRAY,fontSize:10.5,formatter:'+{value}'},splitLine:SP,axisLine:{show:false},min:0,
    max:Math.ceil(Math.max.apply(null,C.cum)*1.12/10)*10},
  series:[{name:'累计隐含加息',type:'line',data:C.cum,symbol:'circle',symbolSize:8,
    lineStyle:{width:2.8,color:B1},    itemStyle:{color:function(p){
      return p.dataIndex===PEAK_I?RED:(p.dataIndex===LAST_I?AMBER:B1);},borderColor:'#fff',borderWidth:2},
    label:{show:true,position:'top',fontSize:11,fontWeight:'bold',color:INK,formatter:'+{c}'},
    areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(31,58,147,.28)'},{offset:1,color:'rgba(31,58,147,.02)'}])},
    markPoint:{symbolSize:0,label:{show:true,fontSize:10.5,fontWeight:'bold'},
      data:[
        {coord:[PEAK_I,C.cum[PEAK_I]],label:{color:RED,position:'top',offset:[0,-14],formatter:'峰值 +'+C.cum[PEAK_I].toFixed(0)+'bp'}},
        {coord:[LAST_I,C.cum[LAST_I]],label:{color:AMBER,position:'bottom',formatter:'回落至 +'+C.cum[LAST_I].toFixed(0)+'bp'}}
      ]}}]});

/* ===== 2.2 泰勒敏感性：网格含当前实际读数3.41%(11月)，避免读数错位 ===== */
var SENS=[];
var GRID=[3.50,3.41,3.40,3.30,3.26,3.20,3.10,3.00,2.90,2.80,2.70,2.60,2.50];
GRID.forEach(function(pi){
  var t=1.4+pi+0.5*(pi-2)+0.5*(4.2-4.0);
  SENS.push([pi.toFixed(2),Math.round((t-4.25)*100)]);
});

mk('c_sens',{grid:{left:48,right:20,top:30,bottom:32},
  tooltip:Object.assign({trigger:'axis',formatter:function(p){
    return '核心PCE '+p[0].name+'%<br>泰勒目标利率 <b>'+(4.25+p[0].value/100).toFixed(2)+'%</b><br>隐含加息 <b>'+(p[0].value>0?'+':'')+p[0].value+'bp</b>';}},TT),
  xAxis:{type:'category',data:SENS.map(function(s){return s[0];}),axisLabel:{color:GRAY,fontSize:10,rotate:30},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',axisLabel:{color:GRAY,fontSize:10.5,formatter:'{value}'},splitLine:SP,axisLine:{show:false}},
  series:[{name:'隐含加息bp',type:'line',data:SENS.map(function(s){return s[1];}),symbol:'circle',symbolSize:6,
   lineStyle:{width:2.4,color:B1},itemStyle:{color:function(p){return p.value>0?B1:TEAL;}},
   markLine:{silent:true,symbol:'none',lineStyle:{color:INK,width:1.2},
    data:[{yAxis:0,label:{formatter:'0 = 无需加息',color:GRAY,fontSize:9.5,position:'end'}}]},
   markPoint:{symbolSize:0,label:{show:true,fontSize:10.5,fontWeight:'bold'},
    data:[
     {coord:['3.41',137],label:{color:B1,position:'top',formatter:'当前3.41%(11月) → +137bp'}},
     {coord:['2.70',30],label:{color:AMBER,position:'top',formatter:'SEP预测2.7% → +30bp'}}
    ]}}]});

/* ===== 2.3 扩散指数 ===== */
mk('c_diff',{grid:{left:46,right:20,top:28,bottom:28},
  tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},valueFormatter:function(v){return v+'%';}},TT),
  xAxis:{type:'category',data:['疫情前20年均值','2026年12月（当前）','理想状态（近2%目标）'],
    axisLabel:{color:'#5a6170',fontSize:11,interval:0},axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',axisLabel:{color:GRAY,fontSize:10.5,formatter:'{value}%'},splitLine:SP,axisLine:{show:false},max:60},
  series:[{name:'扩散指数',type:'bar',barWidth:'42%',
   data:[{value:32,itemStyle:{color:B3}},{value:52,itemStyle:{color:B1}},{value:25,itemStyle:{color:TEAL,opacity:.55}}],
   label:{show:true,position:'top',fontSize:14,fontWeight:'bold',formatter:'{c}%',
    color:function(p){return p.dataIndex===1?B1:(p.dataIndex===0?GRAY:TEAL);}},
   markLine:{silent:true,symbol:'none',lineStyle:{color:AMBER,type:'dashed',width:1.4},
    label:{formatter:'转向阈值 40%',color:AMBER,fontSize:9.5,position:'end'},data:[{yAxis:40}]}}]});

/* ===== 2.3 初请（对数坐标：既保留疫情峰值，又看清非疫情期细节） ===== */
var cl=F.claims;
mk('c_claims',{grid:{left:54,right:20,top:30,bottom:26},
  tooltip:Object.assign({trigger:'axis',
    valueFormatter:function(v){return v==null?'-':(v/10000).toFixed(1)+' 万人';}},TT),
  legend:{data:['周初请','四周均值'],top:0,itemWidth:13,itemHeight:7,textStyle:{fontSize:10.5,color:GRAY}},
  xAxis:{type:'category',data:cl.date,axisLabel:{color:GRAY,fontSize:10,formatter:function(v){return v.slice(2,7);}},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'log',name:'万人（对数轴）',nameTextStyle:{color:GRAY,fontSize:10},
    min:150000,max:7000000,
    axisLabel:{color:GRAY,fontSize:10.5,formatter:function(v){
      var w=v/10000; return w>=100?w.toFixed(0):w.toFixed(0);}},
    splitLine:SP,axisLine:{show:false}},
  series:[
   {name:'周初请',type:'bar',data:cl.v,barMaxWidth:3,itemStyle:{color:B3}},
   {name:'四周均值',type:'line',data:cl.ma,symbol:'none',connectNulls:true,
    lineStyle:{width:2.6,color:B1},itemStyle:{color:B1},
    markLine:{silent:true,symbol:'none',
     data:[
      {yAxis:250000,lineStyle:{color:AMBER,type:'dashed',width:1.5},
       label:{formatter:'转向阈值 25万',color:AMBER,fontSize:9.5,position:'end'}},
      {yAxis:221750,lineStyle:{color:RED,type:'dotted',width:1.3},
       label:{formatter:'中位 22.2万',color:RED,fontSize:9.5,position:'start'}}]},
    markPoint:{symbolSize:0,label:{show:true,fontSize:10.5,color:B1,fontWeight:'bold',position:'top',formatter:'18.45万（历史最低）'},
     data:[{coord:[cl.date.length-1,cl.ma[cl.ma.length-1]]}]}}]});

/* ===== 2.4 票委矩阵（蓝白灰） ===== */
var PERIODS=['7月','9月','10月','11月','12/11-13','12/14-16'];
var MEM=[
 {n:'哈马克',r:'克利夫兰·轮值',s:[3,3,3,3,3,3],say:'小幅多次连续加息；政策"未适当限制经济"'},
 {n:'卡什卡里',r:'明尼阿波利斯·轮值',s:[3,3,3,3,3,3],say:'通胀仍过高；多数人预计明年至少再加两次'},
 {n:'洛根',r:'达拉斯·轮值',s:[3,3,3,3,3,3],say:'至少再加息两次25bp；当前低50bp'},
 {n:'沃勒',r:'理事·常任',s:[null,2,2,3,2,2],say:'12月+1月各25bp优于一次50bp（软化）'},
 {n:'库克',r:'理事·常任',s:[null,2,3,3,3,3],say:'至少还应加息两到三次；通胀已扩散'},
 {n:'威廉姆斯',r:'纽约·副主席',s:[null,2,1,1,2,3],say:'"数据非常明确"；AI成持续通胀推手'},
 {n:'穆萨莱姆',r:'圣路易斯·非票委',s:[null,null,2,2,3,3],say:'加息数次直至2027春；金融条件不具限制性'},
 {n:'巴尔',r:'理事·常任',s:[null,1,1,2,2,2],say:'通胀过高；金融条件仍相当宽松'},
 {n:'保尔森',r:'费城·轮值',s:[null,1,1,2,2,2],say:'方向明确向上，但不预设节奏'},
 {n:'杰斐逊',r:'副主席·常任',s:[null,1,1,1,1,1],say:'AI推升通胀，生产率改善在"未来"'},
 {n:'鲍威尔',r:'理事(前主席)',s:[null,1,1,1,1,1],say:'留任理事；形成双重权力中心'},
 {n:'鲍曼',r:'监管副主席·常任',s:[null,null,null,1,1,1],say:'量化通胀来源；近期未就货币政策置评'},
 {n:'沃什',r:'主席',s:[null,2,1,2,2,2],say:'不提交点；1月取决于基础通胀回落速度'},
 {n:'古尔斯比',r:'芝加哥·2027票委',s:[null,null,1,2,2,2],say:'服务通胀转向需求过热；需更积极'},
 {n:'巴尔金',r:'里士满·2027票委',s:[null,null,1,1,1,1],say:'倾向渐进；怀疑Q1企业大幅提价'},
 {n:'戴利',r:'旧金山·2027票委',s:[null,null,1,1,1,1],say:'仍需收紧，但立场相对温和'}
];
function cls(v){return v===null?'cx':(v>=3?'c3':(v===2?'c2':(v===1?'c1':'c0')));}
var mh='<thead><tr><th class="nm">票委</th>';
PERIODS.forEach(function(p){mh+='<th>'+p+'</th>';});
mh+='<th style="text-align:left;padding-left:9px;min-width:210px">最新观点</th></tr></thead><tbody>';
MEM.forEach(function(m){
  var isOut=['哈马克','卡什卡里','洛根','保尔森'].indexOf(m.n)>=0;
  mh+='<tr'+(isOut?' class="out"':'')+'><td class="nm"><b>'+m.n+'</b><span class="mini">'+m.r+'</span></td>';
  m.s.forEach(function(v){mh+='<td><span class="cell '+cls(v)+'">'+(v===null?'·':v)+'</span></td>';});
  mh+='<td class="say">'+m.say+'</td></tr>';
});
mh+='</tbody>';
document.getElementById('memtab').innerHTML=mh;

/* ===== 1.3 10Y盈亏平衡通胀 ===== */
var bei=F.bei;
mk('c_bei',{grid:{left:46,right:20,top:28,bottom:26},
  tooltip:Object.assign({trigger:'axis',formatter:function(p){
    return p[0].name+'<br>10Y盈亏平衡通胀 <b>'+p[0].value+'%</b><br><span style="font-size:11px;opacity:.85">市场定价的未来10年平均通胀预期</span>';}},TT),
  xAxis:{type:'category',data:bei.date,axisLabel:{color:GRAY,fontSize:10,formatter:function(v){return v.slice(5);}},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',axisLabel:{color:GRAY,fontSize:10.5,formatter:'{value}%'},splitLine:SP,axisLine:{show:false},min:1.8,max:2.7},
  series:[{name:'盈亏平衡通胀',type:'line',data:bei.v,symbol:'none',lineStyle:{width:2.2,color:TEAL},itemStyle:{color:TEAL},
   areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(14,116,144,.24)'},{offset:1,color:'rgba(14,116,144,.02)'}])},
   markLine:{silent:true,symbol:'none',lineStyle:{color:GREEN,type:'dashed',width:1.5},
    label:{formatter:'2%目标（锚定线）',color:GREEN,fontSize:9.5,position:'start'},data:[{yAxis:2}]},
   markLine:{silent:true,symbol:'none',lineStyle:{color:RED,type:'dotted',width:1.4},
    label:{formatter:'2.5%脱锚警戒',color:RED,fontSize:9.5,position:'start'},data:[{yAxis:2.5}]},
   markPoint:{symbolSize:0,label:{show:true,fontSize:10.5,color:TEAL,fontWeight:'bold',position:'top',formatter:'当前 '+bei.v[bei.v.length-1].toFixed(2)+'%'},
    data:[{coord:[bei.date.length-1,bei.v[bei.v.length-1]]}]}}]});

/* ===== 2.2 泰勒动态推演：加息路径的自我收敛 ===== */
var DYN=[
 {k:'静态基准 2026-12',pi:3.41,u:4.0,pol:4.25},
 {k:'A·加息1次 2027-01',pi:3.41,u:4.0,pol:4.50},
 {k:'A·加息1次 2027-06',pi:3.11,u:4.1,pol:4.50},
 {k:'A·加息1次 2027-12',pi:2.96,u:4.2,pol:4.50},
 {k:'B·加息2次 2027-03',pi:3.41,u:4.0,pol:4.75},
 {k:'B·加息2次 2027-06',pi:3.11,u:4.1,pol:4.75},
 {k:'B·加息2次 2027-09',pi:2.91,u:4.3,pol:4.75},
 {k:'B·加息2次 2027-12',pi:2.70,u:4.2,pol:4.75}
];
DYN.forEach(function(d){d.t=1.4+d.pi+0.5*(d.pi-2)+0.5*(4.2-d.u);d.gap=Math.round((d.t-d.pol)*100);});
mk('c_dyn',{grid:{left:158,right:60,top:24,bottom:26},
  tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},
    formatter:function(p){var d=DYN[p[0].dataIndex];
      return '<b>'+d.k+'</b><br>核心PCE '+d.pi+'% · 失业率 '+d.u+'%<br>泰勒目标利率 <b>'+d.t.toFixed(2)+'%</b><br>政策利率 '+d.pol+'% → 缺口 <b>'+(d.gap>0?'+':'')+d.gap+'bp</b>';}},TT),
  xAxis:{type:'value',min:-60,max:130,axisLabel:{color:GRAY,fontSize:10.5,formatter:'{value}'},splitLine:SP,axisLine:{show:false}},
  yAxis:{type:'category',data:DYN.map(function(d){return d.k;}),
    axisLabel:{color:'#5a6170',fontSize:11},axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  series:[{name:'泰勒缺口',type:'bar',barWidth:'56%',
   data:DYN.map(function(d){return{value:d.gap,itemStyle:{color:d.gap>0?B1:TEAL,borderRadius:d.gap>0?[0,3,3,0]:[3,0,0,3]}};}),
   label:{show:true,position:function(p){return p.value>=0?'right':'left';},fontSize:11,fontWeight:'bold',
    color:function(p){return p.value>=0?B1:TEAL;},
    formatter:function(p){return (p.value>0?'+':'')+p.value+'bp';}},
   markLine:{silent:true,symbol:'none',lineStyle:{color:INK,width:1.4},
    data:[{xAxis:0,label:{show:false}}]}}]});


/* ===== 1.3 2Y-上沿 ===== */
var sp=F.spread;
mk('c_spread',{grid:{left:46,right:44,top:28,bottom:26},
  tooltip:Object.assign({trigger:'axis'},TT),
  legend:{data:['2Y美债','政策利率上沿','利差（右轴）'],top:0,itemWidth:13,itemHeight:7,textStyle:{fontSize:10.5,color:GRAY}},
  xAxis:{type:'category',data:sp.date,axisLabel:{color:GRAY,fontSize:10,formatter:function(v){return v.slice(5);}},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:[{type:'value',name:'%',nameTextStyle:{color:GRAY,fontSize:10},axisLabel:AX,splitLine:SP,axisLine:{show:false},scale:true},
   {type:'value',name:'bp',nameTextStyle:{color:GRAY,fontSize:10},axisLabel:AX,splitLine:{show:false},axisLine:{show:false}}],
  series:[
   {name:'2Y美债',type:'line',data:sp.y2,symbol:'none',lineStyle:{width:2,color:B1},itemStyle:{color:B1}},
   {name:'政策利率上沿',type:'line',data:sp.up,symbol:'none',lineStyle:{width:2,color:INK,type:'dashed'},itemStyle:{color:INK},step:'end'},
   {name:'利差（右轴）',type:'line',yAxisIndex:1,data:sp.v.map(function(x){return Math.round(x*100);}),symbol:'none',lineStyle:{width:0},
    areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(31,58,147,.34)'},{offset:1,color:'rgba(31,58,147,.02)'}])},
    markLine:{silent:true,symbol:'none',lineStyle:{color:TEAL,type:'dashed',width:1.4},
     label:{formatter:'0轴=定价降息',color:TEAL,fontSize:9.5,position:'end'},data:[{yAxis:0}]}}]});

/* ===== 1.3 10Y-2Y ===== */
mk('c_curve',{grid:{left:46,right:44,top:28,bottom:26},
  tooltip:Object.assign({trigger:'axis'},TT),
  legend:{data:['10Y-2Y利差（右轴）','2Y','10Y'],top:0,itemWidth:13,itemHeight:7,textStyle:{fontSize:10.5,color:GRAY}},
  xAxis:{type:'category',data:sp.date,axisLabel:{color:GRAY,fontSize:10,formatter:function(v){return v.slice(5);}},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:[{type:'value',name:'%',nameTextStyle:{color:GRAY,fontSize:10},axisLabel:AX,splitLine:SP,axisLine:{show:false},scale:true},
   {type:'value',name:'bp',nameTextStyle:{color:GRAY,fontSize:10},axisLabel:AX,splitLine:{show:false},axisLine:{show:false}}],
  series:[
   {name:'2Y',type:'line',data:sp.y2,symbol:'none',lineStyle:{width:1.8,color:B2},itemStyle:{color:B2}},
   {name:'10Y',type:'line',data:sp.y10,symbol:'none',lineStyle:{width:1.8,color:B1},itemStyle:{color:B1}},
   {name:'10Y-2Y利差（右轴）',type:'bar',yAxisIndex:1,data:sp.date.map(function(d,i){return Math.round((sp.y10[i]-sp.y2[i])*100);}),
    itemStyle:{color:function(p){return p.value<0?TEAL:(p.value<25?B3:B2);},opacity:.75},
    markLine:{silent:true,symbol:'none',lineStyle:{color:RED,type:'dashed',width:1.4},
     label:{formatter:'0轴=倒挂（历史对应加息终点）',color:RED,fontSize:9.5,position:'end'},data:[{yAxis:0}]}}]});

/* ===== 2.1 点阵图 ===== */
mk('c_dot',{grid:{left:44,right:12,top:26,bottom:26},
  tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},
    formatter:function(p){return p[0].name+'<br>'+p[0].seriesName+': <b>'+p[0].value+'</b> 人';}},TT),
  legend:{data:['9月','12月'],top:0,itemWidth:11,itemHeight:7,textStyle:{fontSize:10.5,color:GRAY}},
  xAxis:{type:'category',data:['降2次','降1次','不动','加1次','加2次','加3次','加4次'],
    axisLabel:{color:'#5a6170',fontSize:10.5},axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',name:'人数',nameTextStyle:{color:GRAY,fontSize:10},axisLabel:AX,splitLine:SP,axisLine:{show:false}},
  series:[
   {name:'9月',type:'bar',barWidth:'34%',itemStyle:{color:B3,borderRadius:[3,3,0,0]},
    data:[1,0,6,8,0,0,0],label:{show:true,position:'top',fontSize:10.5,color:GRAY,formatter:function(p){return p.value||'';}}},
   {name:'12月',type:'bar',barWidth:'34%',itemStyle:{color:B1,borderRadius:[3,3,0,0]},
    data:[1,0,0,0,9,8,0],label:{show:true,position:'top',fontSize:11,color:INK,fontWeight:'bold',formatter:function(p){return p.value||'';}}}
  ]});

/* ===== 2.1 SEP 对比 ===== */
mk('c_sep',{grid:{left:42,right:12,top:26,bottom:26},
  tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},valueFormatter:function(v){return v+'%';}},TT),
  legend:{data:['9月','12月'],top:0,itemWidth:11,itemHeight:7,textStyle:{fontSize:10.5,color:GRAY}},
  xAxis:{type:'category',data:['26GDP','27GDP','长期GDP','27核心PCE','27失业','27利率','长期中性'],
    axisLabel:{color:'#5a6170',fontSize:10,interval:0},axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',axisLabel:{color:GRAY,fontSize:10.5,formatter:'{value}'},splitLine:SP,axisLine:{show:false}},
  series:[
   {name:'9月',type:'bar',barWidth:'34%',itemStyle:{color:B3,borderRadius:[3,3,0,0]},data:[2.3,2.4,2.0,2.5,4.1,4.1,3.2]},
   {name:'12月',type:'bar',barWidth:'34%',itemStyle:{color:B1,borderRadius:[3,3,0,0]},data:[2.9,2.5,2.2,2.7,4.2,4.6,3.4],
    label:{show:true,position:'top',fontSize:10,color:B1,fontWeight:'bold',formatter:'{c}'}}
  ]});

/* ===== 2.2 核心PCE ===== */
var cp=F.corepce;
mk('c_pce',{grid:{left:44,right:16,top:28,bottom:26},
  tooltip:Object.assign({trigger:'axis',valueFormatter:function(v){return v==null?'-':v+'%';}},TT),
  legend:{data:['同比','6个月年化','3个月年化'],top:0,itemWidth:13,itemHeight:7,textStyle:{fontSize:10.5,color:GRAY}},
  xAxis:{type:'category',data:cp.date,axisLabel:{color:GRAY,fontSize:10,formatter:function(v){return v.slice(2,7);}},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',axisLabel:{color:GRAY,fontSize:10.5,formatter:'{value}'},splitLine:SP,axisLine:{show:false},min:1.5},
  series:[
   {name:'同比',type:'line',data:cp.yoy,symbol:'none',lineStyle:{width:2.4,color:B1},itemStyle:{color:B1}},
   {name:'6个月年化',type:'line',data:cp.sa6,symbol:'none',lineStyle:{width:2,color:TEAL},itemStyle:{color:TEAL}},
   {name:'3个月年化',type:'line',data:cp.sa3,symbol:'none',lineStyle:{width:2,color:AMBER,type:'dashed'},itemStyle:{color:AMBER},
    markLine:{silent:true,symbol:'none',lineStyle:{color:GRAY,type:'dotted',width:1.4},
     label:{formatter:'2%目标',color:GRAY,fontSize:9.5,position:'end'},data:[{yAxis:2}]}}
  ]});

/* ===== 2.2 失业率 ===== */
var ur=F.unrate;
mk('c_un',{grid:{left:44,right:18,top:28,bottom:26},
  tooltip:Object.assign({trigger:'axis',valueFormatter:function(v){return v+'%';}},TT),
  xAxis:{type:'category',data:ur.date,axisLabel:{color:GRAY,fontSize:10,formatter:function(v){return v.slice(2,7);}},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',axisLabel:{color:GRAY,fontSize:10.5,formatter:'{value}'},splitLine:SP,axisLine:{show:false},min:3.4,max:4.8},
  series:[{name:'失业率',type:'line',data:ur.v,symbol:'circle',symbolSize:4,lineStyle:{width:2.4,color:B1},itemStyle:{color:B1},
   areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(31,58,147,.22)'},{offset:1,color:'rgba(31,58,147,.02)'}])},
   markLine:{silent:true,symbol:'none',lineStyle:{color:AMBER,type:'dashed',width:1.6},
    label:{formatter:'SEP长期 4.2%',color:AMBER,fontSize:9.5,position:'start'},data:[{yAxis:4.2}]},
   markPoint:{symbolSize:0,label:{show:true,fontSize:11,color:B1,fontWeight:'bold',position:'bottom',formatter:'当前4.0%（低于假设）'},
    data:[{coord:[ur.date.length-1,ur.v[ur.v.length-1]]}]}}]});

/* ===== 2.4 票委矩阵（蓝白灰） ===== */
var PERIODS=['7月','9月','10月','11月','12/11-13','12/14-16'];
var MEM=[
 {n:'哈马克',r:'克利夫兰·轮值',s:[3,3,3,3,3,3],say:'小幅多次连续加息；政策"未适当限制经济"'},
 {n:'卡什卡里',r:'明尼阿波利斯·轮值',s:[3,3,3,3,3,3],say:'通胀仍过高；多数人预计明年至少再加两次'},
 {n:'洛根',r:'达拉斯·轮值',s:[3,3,3,3,3,3],say:'至少再加息两次25bp；当前低50bp'},
 {n:'沃勒',r:'理事·常任',s:[null,2,2,3,2,2],say:'12月+1月各25bp优于一次50bp（软化）'},
 {n:'库克',r:'理事·常任',s:[null,2,3,3,3,3],say:'至少还应加息两到三次；通胀已扩散'},
 {n:'威廉姆斯',r:'纽约·副主席',s:[null,2,1,1,2,3],say:'"数据非常明确"；AI成持续通胀推手'},
 {n:'穆萨莱姆',r:'圣路易斯·非票委',s:[null,null,2,2,3,3],say:'加息数次直至2027春；金融条件不具限制性'},
 {n:'巴尔',r:'理事·常任',s:[null,1,1,2,2,2],say:'通胀过高；金融条件仍相当宽松'},
 {n:'保尔森',r:'费城·轮值',s:[null,1,1,2,2,2],say:'方向明确向上，但不预设节奏'},
 {n:'杰斐逊',r:'副主席·常任',s:[null,1,1,1,1,1],say:'AI推升通胀，生产率改善在"未来"'},
 {n:'鲍威尔',r:'理事(前主席)',s:[null,1,1,1,1,1],say:'留任理事；形成双重权力中心'},
 {n:'鲍曼',r:'监管副主席·常任',s:[null,null,null,1,1,1],say:'量化通胀来源；近期未就货币政策置评'},
 {n:'沃什',r:'主席',s:[null,2,1,2,2,2],say:'不提交点；1月取决于基础通胀回落速度'},
 {n:'古尔斯比',r:'芝加哥·2027票委',s:[null,null,1,2,2,2],say:'服务通胀转向需求过热；需更积极'},
 {n:'巴尔金',r:'里士满·2027票委',s:[null,null,1,1,1,1],say:'倾向渐进；怀疑Q1企业大幅提价'},
 {n:'戴利',r:'旧金山·2027票委',s:[null,null,1,1,1,1],say:'仍需收紧，但立场相对温和'}
];
function cls(v){return v===null?'cx':(v>=3?'c3':(v===2?'c2':(v===1?'c1':'c0')));}
var mh='<thead><tr><th class="nm">票委</th>';
PERIODS.forEach(function(p){mh+='<th>'+p+'</th>';});
mh+='<th style="text-align:left;padding-left:9px;min-width:210px">最新观点</th></tr></thead><tbody>';
MEM.forEach(function(m){
  var isOut=['哈马克','卡什卡里','洛根','保尔森'].indexOf(m.n)>=0;
  mh+='<tr'+(isOut?' class="out"':'')+'><td class="nm"><b>'+m.n+'</b><span class="mini">'+m.r+'</span></td>';
  m.s.forEach(function(v){mh+='<td><span class="cell '+cls(v)+'">'+(v===null?'·':v)+'</span></td>';});
  mh+='<td class="say">'+m.say+'</td></tr>';
});
mh+='</tbody>';
document.getElementById('memtab').innerHTML=mh;


/* ===== 2.3 初请·放大视图（剔除疫情异常期，聚焦18-45万区间） ===== */
var cl2={date:[],v:[],ma:[]};
F.claims.date.forEach(function(d,i){
  if(d>='2020-03-01'&&d<='2021-06-30')return;   // 剔除疫情异常期
  if(F.claims.ma[i]==null)return;                // 四周均值未形成的前3点
  cl2.date.push(d); cl2.v.push(F.claims.v[i]); cl2.ma.push(F.claims.ma[i]);
});
mk('c_claims2',{grid:{left:54,right:20,top:30,bottom:26},
  tooltip:Object.assign({trigger:'axis',
    valueFormatter:function(v){return v==null?'-':(v/10000).toFixed(1)+' 万人';}},TT),
  legend:{data:['周初请','四周均值'],top:0,itemWidth:13,itemHeight:7,textStyle:{fontSize:10.5,color:GRAY}},
  xAxis:{type:'category',data:cl2.date,axisLabel:{color:GRAY,fontSize:10,formatter:function(v){return v.slice(2,7);}},
    axisLine:{lineStyle:{color:'#dfe2e7'}},axisTick:{show:false}},
  yAxis:{type:'value',name:'万人',nameTextStyle:{color:GRAY,fontSize:10},min:160000,max:460000,
    axisLabel:{color:GRAY,fontSize:10.5,formatter:function(v){return (v/10000).toFixed(0);}},
    splitLine:SP,axisLine:{show:false}},
  series:[
   {name:'周初请',type:'bar',data:cl2.v,barMaxWidth:3,itemStyle:{color:B3}},
   {name:'四周均值',type:'line',data:cl2.ma,symbol:'none',connectNulls:true,
    lineStyle:{width:2.6,color:B1},itemStyle:{color:B1},
    markLine:{silent:true,symbol:'none',
     data:[
      {yAxis:250000,lineStyle:{color:AMBER,type:'dashed',width:1.5},
       label:{formatter:'转向阈值 25万',color:AMBER,fontSize:9.5,position:'end'}},
      {yAxis:221750,lineStyle:{color:RED,type:'dotted',width:1.3},
       label:{formatter:'中位 22.2万',color:RED,fontSize:9.5,position:'start'}}]},
    markPoint:{symbolSize:0,label:{show:true,fontSize:10.5,color:B1,fontWeight:'bold',position:'top',formatter:'18.45万'},
     data:[{coord:[cl2.date.length-1,cl2.ma[cl2.ma.length-1]]}]}}]});


/* ===== 2.4 实时票委表态（金十自动抓取） ===== */
/* 金十文本清洗：去【】头的"美联储XX："前缀、去"金十数据X月X日讯"模板句、
   去"表示，"套话开头；截断按句子边界，不拦腰斩断 */
function JIN_HEAD(t){
  var m=String(t).match(/【([^】]+)】/);
  if(!m)return '';
  return m[1].replace(/^美联储[^：:，。]{2,12}[：:]/,'')
    .replace(/金十数据\d+月\d+日讯(（[^）]{1,12}）)?[：:，,；。]?/g,'').trim();
}
function JIN_BODY(t,n){
  var s=String(t).replace(/【[^】]+】/g,'')
    .replace(/金十数据\d+月\d+日讯(（[^）]{1,12}）)?[：:，,；。]?/g,'')
    .replace(/^美联储[^，。：:]{2,12}[：:]?/,'')
    .replace(/^美联储[^，。]{2,12}表示[，,]?/,'')
    .replace(/（金十）/g,'')
    .replace(/\s+/g,' ').trim();
  if(n&&s.length>n){
    var seg=s.slice(0,n);
    var i=Math.max(seg.lastIndexOf('。'),seg.lastIndexOf('；'),seg.lastIndexOf('！'),seg.lastIndexOf('？'));
    s=(i>30?seg.slice(0,i+1):seg)+'…';
  }
  return s;
}
function JIN_DUP(a,b){ /* 近似去重：清洗后前25字相同视为重复 */
  return a.slice(0,25)===b.slice(0,25);
}
(function(){
  var el=document.getElementById('live-fedspeak');
  if(!el) return;
  var J=window.JIN10;
  if(!J||!J.fedspeak||!J.fedspeak.length){
    el.innerHTML='<div class="cap">暂无自动抓取数据</div>';return;
  }
  // 按票委分组
  var by={};
  J.fedspeak.forEach(function(x){(by[x.who]=by[x.who]||[]).push(x);});
  var names=Object.keys(by).sort(function(a,b){
    return (by[b][0].voter2026?1:0)-(by[a][0].voter2026?1:0)||by[b].length-by[a].length;
  });
  var h='<div class="cap" style="border-top:none;margin-top:0;padding-top:0">'
    +'<span class="k">更新</span> '+J.updated+' · 共 '+J.fedspeak.length+' 条 · '
    +names.length+' 位票委有表态</div>';
  h+='<div class="tw"><table><thead><tr><th style="width:88px">票委</th>'
    +'<th style="width:128px">职务</th><th style="width:74px">投票权</th>'
    +'<th>最新表态（按时间倒序）</th></tr></thead><tbody>';
  names.forEach(function(n){
    var arr=by[n], r=arr[0];
    var badge=(r.voter2026&&r.voter2027)?'<span class="badge bh_">26+27</span>'
      :(r.voter2026?'<span class="badge bh_">2026</span>'
      :(r.voter2027?'<span class="badge bm_">2027</span>':'<span class="badge bm_">非票委</span>'));
    var lines=[],seen=[];
    arr.slice(0,4).forEach(function(x){
      var hd=JIN_HEAD(x.text), bd=JIN_BODY(x.text,70);
      var txt=hd?'<b>'+hd+'</b> '+bd:bd;
      if(seen.some(function(p){return JIN_DUP(p,txt);}))return;
      seen.push(txt);
      lines.push('<div style="margin-bottom:3px"><span style="color:var(--ink3);font-size:10.5px">'
        +x.time.slice(5,16)+'</span> '+txt+'</div>');
    });
    lines=lines.join('');
    h+='<tr><td><b>'+n+'</b><span class="mini">'+arr.length+' 条</span></td>'
      +'<td>'+r.role+'</td><td>'+badge+'</td><td>'+lines+'</td></tr>';
  });
  h+='</tbody></table></div>';
  // 实时报价条
  if(J.quotes&&Object.keys(J.quotes).length){
    h+='<div class="cap"><span class="k">实时报价</span> ';
    h+=Object.keys(J.quotes).map(function(k){
      var q=J.quotes[k], up=parseFloat(q.ups_percent);
      return '<span style="margin-right:12px">'+q.name+' <b>'+q.close+'</b> '
        +'<span style="color:'+(up>=0?'var(--up)':'var(--down)')+'">'
        +(up>=0?'+':'')+q.ups_percent+'%</span></span>';
    }).join('');
    h+='</div>';
  }
  el.innerHTML=h;
})();

/* ===== 2.4b 今日票委聚焦 + 历史归档（自动） ===== */
(function(){
  var elF=document.getElementById('daily-focus');
  var elA=document.getElementById('speak-archive');
  var J=window.JIN10;
  if(!elF||!J||!J.fedspeak||!J.fedspeak.length){
    if(elF) elF.innerHTML='<div class="cap">暂无自动抓取数据</div>';
    return;
  }
  function esc(s){return String(s).replace(/</g,'&lt;');}
  // 按日期分组（MM/DD，倒序）
  var byDate={};
  J.fedspeak.forEach(function(x){
    var d=x.time.slice(5,10).replace('-','/');
    (byDate[d]=byDate[d]||[]).push(x);
  });
  var days=Object.keys(byDate).sort().reverse();
  // ---- 今日聚焦 = 数据中最新一天 ----
  var latest=days[0], arr=byDate[latest];
  var spk={};
  arr.forEach(function(x){(spk[x.who]=spk[x.who]||[]).push(x);});
  var order=Object.keys(spk).sort(function(a,b){
    return spk[b][0].time.localeCompare(spk[a][0].time);});
  var h='<div class="cap" style="border-top:none;margin-top:0;padding-top:0">'
    +'<span class="k">最新</span> '+latest.split('/')[0]+'月'+latest.split('/')[1]+'日 · 共 '
    +arr.length+' 条 · '+order.length+' 位票委表态</div>';
  order.forEach(function(n){
    var a=spk[n], r=a[0];
    var badge=(r.voter2026&&r.voter2027)?'26+27':(r.voter2026?'2026':(r.voter2027?'2027':'非票委'));
    var items=[],seen=[];
    a.slice(0,3).forEach(function(x){
      var hd=JIN_HEAD(x.text), bd=JIN_BODY(x.text,80);
      var key=esc(hd+bd);
      if(seen.some(function(p){return JIN_DUP(p,key);}))return;
      seen.push(key);
      items.push('<div style="margin-top:4px;line-height:1.55">'
        +(hd?'<b>'+esc(hd)+'</b>':'')
        +(bd?'<span style="color:var(--ink2)">　'+bd+'</span>':'')
        +'<span style="color:var(--ink3);font-size:10px">（'+x.time.slice(11,16)+'）</span></div>');
    });
    if(!items.length)items.push('<div style="margin-top:4px;color:var(--ink3)">当日多条重复表态，已合并</div>');
    var itemsStr=items.join('');
    h+='<div style="padding:7px 0;border-bottom:1px dashed var(--line)">'
      +'<b>'+n+'</b><span class="mini">'+r.role+' · '+badge+' · '+a.length+'条</span>'+itemsStr+'</div>';
  });
  elF.innerHTML=h;
  // ---- 历史归档（其余日期，倒序） ----
  if(elA){
    var ha='';
    days.slice(1).forEach(function(d){
      var a=byDate[d], s={};
      a.forEach(function(x){(s[x.who]=s[x.who]||[]).push(x);});
      ha+='<div style="padding:8px 0;border-bottom:1px dashed var(--line)">'
        +'<b style="color:var(--ink)">'+d.split('/')[0]+'月'+d.split('/')[1]+'日</b>'
        +'<span class="mini">'+a.length+' 条 · '+Object.keys(s).length+' 位票委</span>';
      Object.keys(s).sort(function(a,b){
        return s[b][0].time.localeCompare(s[a][0].time);}).forEach(function(n){
        var x=s[n][0], hd=JIN_HEAD(x.text);
        ha+='<div style="margin-top:3px;padding-left:8px;font-size:11.5px;line-height:1.55;color:var(--ink2)">'
          +'<b style="color:var(--ink)">'+n+'</b>：'
          +(hd?esc(hd):JIN_BODY(x.text,60))+'</div>';
      });
      ha+='</div>';
    });
    elA.innerHTML=ha||'<div class="cap">暂无更早归档</div>';
  }
})();


})();
