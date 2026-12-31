// 导出文件的内容。GBF-编号.json 是给模拟器读的，字段和顺序不能改
function simulatorExport(session,rows){return JSON.stringify({session,rows,boss:buildBossLog(rows)})}
function bossExport(session,rows){return JSON.stringify({recorded:session.id,version:session.version,...buildBossLog(rows)},null,1)}
