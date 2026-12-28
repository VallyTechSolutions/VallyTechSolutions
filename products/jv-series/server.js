const express=require('express'),fs=require('fs');
const app=express();
app.get('/api/episodes',(req,res)=>res.json(JSON.parse(fs.readFileSync('episodes.json')).reverse()));
app.use(express.static('public'));
app.listen(process.env.PORT||3000);
