(function(){
  const c=window.VALLY_CLOUD_CONFIG,s=window.supabase.createClient(c.url,c.key),$=id=>document.getElementById(id);
  const auth=$('authPanel'),drive=$('drivePanel'),ownerPanel=$('ownerPanel'),ownerClaim=$('ownerClaim');
  $('year').textContent=new Date().getFullYear();
  const msg=(id,t)=>$(id).textContent=t,OWNER_EMAIL='vallytechsolutions.bizassist26@outlook.com';
  const safeName=name=>name.replace(/[\\\\/]/g,'_').replace(/[\\x00-\\x1f]/g,'_');
  function render(session){
    auth.classList.toggle('hidden',!!session);drive.classList.toggle('hidden',!session);
    if(!session){ownerPanel.classList.add('hidden');ownerClaim.classList.add('hidden');return}
    const user=session.user,isOwner=user.app_metadata&&user.app_metadata.role==='owner',isOwnerEmail=(user.email||'').toLowerCase()===OWNER_EMAIL;
    ownerPanel.classList.toggle('hidden',!isOwner);ownerClaim.classList.toggle('hidden',isOwner||!isOwnerEmail||!user.email_confirmed_at);
    $('accountLabel').textContent=user.email||'Signed in';load();
  }
  async function load(){
    const [{data:folders,error:a},{data:files,error:b}]=await Promise.all([
      s.from('folders').select('id,name').order('name'),
      s.from('files').select('id,name,size_bytes,storage_path,updated_at').order('created_at',{ascending:false})
    ]);
    const list=$('fileList');list.replaceChildren();
    if(a||b){msg('driveMessage',(a||b).message);return}
    for(const f of folders||[]){const row=document.createElement('div');row.className='file-row';row.textContent='📁 '+f.name;list.append(row)}
    for(const f of files||[]){
      const row=document.createElement('div'),label=document.createElement('div'),small=document.createElement('small'),actions=document.createElement('div'),button=document.createElement('button'),history=document.createElement('button'),replace=document.createElement('button'),picker=document.createElement('input');
      row.className='file-row';label.textContent='📄 '+f.name;small.textContent=(f.size_bytes||0).toLocaleString()+' bytes';label.append(small);
      button.textContent='Download';button.onclick=()=>downloadPath(f.storage_path,f.name);
      history.textContent='History';history.className='secondary';history.onclick=()=>showHistory(f,row);
      replace.textContent='Replace';replace.className='secondary';picker.type='file';picker.hidden=true;picker.onchange=()=>{if(picker.files[0])replaceFile(f,picker.files[0]);picker.value=''};
      replace.onclick=()=>picker.click();actions.className='file-actions';actions.append(button,history,replace,picker);row.append(label,actions);list.append(row);
    }
    if(!list.children.length)list.innerHTML='<p class="notice">Your workspace is ready. Create a folder or upload your first file.</p>';
  }
  async function downloadPath(path,name){
    const {data,error}=await s.storage.from('vallytech-customer-files').download(path);
    if(error){msg('driveMessage',error.message);return}
    const u=URL.createObjectURL(data),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
  }
  async function showHistory(file,row){
    const old=row.querySelector('.version-history');if(old){old.remove();return}
    const panel=document.createElement('div');panel.className='version-history';panel.textContent='Loading version history…';row.after(panel);
    const {data,error}=await s.from('file_versions').select('id,version_number,size_bytes,created_at,storage_path').eq('file_id',file.id).order('version_number',{ascending:false});
    panel.replaceChildren();
    if(error){panel.textContent='Could not load history: '+error.message;return}
    if(!data?.length){panel.textContent='No saved versions yet. Replace this file to begin its version history.';return}
    const heading=document.createElement('strong');heading.textContent='Version history';panel.append(heading);
    for(const v of data){const item=document.createElement('div'),info=document.createElement('span'),btn=document.createElement('button');item.className='version-row';info.textContent='Version '+v.version_number+' · '+new Date(v.created_at).toLocaleString()+' · '+(v.size_bytes||0).toLocaleString()+' bytes';btn.textContent='Download';btn.onclick=()=>downloadPath(v.storage_path,file.name);item.append(info,btn);panel.append(item)}
  }
  async function replaceFile(file,newFile){
    if(newFile.size>52428800){msg('driveMessage',newFile.name+' exceeds the 50 MB file limit.');return}
    const {data:versions,error:versionError}=await s.from('file_versions').select('version_number').eq('file_id',file.id).order('version_number',{ascending:false}).limit(1);
    if(versionError){msg('driveMessage','Cannot check version history: '+versionError.message);return}
    let latest=versions?.[0]?.version_number||0;
    if(latest===0){
      const {error}=await s.from('file_versions').insert({owner_id:(await s.auth.getUser()).data.user.id,file_id:file.id,version_number:1,storage_path:file.storage_path,size_bytes:file.size_bytes});
      if(error){msg('driveMessage','Could not preserve the current file as version 1: '+error.message);return}
      latest=1;
    }
    const {data:{user}}=await s.auth.getUser(),newPath=user.id+'/'+file.id+'/'+crypto.randomUUID()+'/'+safeName(newFile.name||file.name);
    msg('driveMessage','Saving new version of '+file.name+'…');
    const {error:uploadError}=await s.storage.from('vallytech-customer-files').upload(newPath,newFile,{upsert:false,contentType:newFile.type||'application/octet-stream'});
    if(uploadError){msg('driveMessage',uploadError.message);return}
    const {error:insertError}=await s.from('file_versions').insert({owner_id:user.id,file_id:file.id,version_number:latest+1,storage_path:newPath,size_bytes:newFile.size});
    if(insertError){await s.storage.from('vallytech-customer-files').remove([newPath]);msg('driveMessage','Version record failed; new upload was rolled back: '+insertError.message);return}
    const {error:updateError}=await s.from('files').update({storage_path:newPath,name:file.name,mime_type:newFile.type||'application/octet-stream',size_bytes:newFile.size,updated_at:new Date().toISOString()}).eq('id',file.id);
    if(updateError){await s.from('file_versions').delete().eq('file_id',file.id).eq('version_number',latest+1);await s.storage.from('vallytech-customer-files').remove([newPath]);msg('driveMessage','File update failed; new version was rolled back: '+updateError.message);return}
    msg('driveMessage','Version '+(latest+1)+' saved. Previous versions remain available.');load();
  }
  async function uploadNew(file,user){
    if(file.size>52428800){msg('driveMessage',file.name+' exceeds the 50 MB file limit.');return}
    const id=crypto.randomUUID(),path=user.id+'/'+id+'/'+crypto.randomUUID()+'/'+safeName(file.name);
    const {error:uploadError}=await s.storage.from('vallytech-customer-files').upload(path,file,{upsert:false,contentType:file.type||'application/octet-stream'});
    if(uploadError){msg('driveMessage',uploadError.message);return}
    const {error:rowError}=await s.from('files').insert({id,owner_id:user.id,name:file.name,storage_path:path,mime_type:file.type||'application/octet-stream',size_bytes:file.size});
    if(rowError){await s.storage.from('vallytech-customer-files').remove([path]);msg('driveMessage','Metadata save failed; upload rolled back: '+rowError.message);return}
    const {error:versionError}=await s.from('file_versions').insert({owner_id:user.id,file_id:id,version_number:1,storage_path:path,size_bytes:file.size});
    if(versionError){await s.from('files').delete().eq('id',id);await s.storage.from('vallytech-customer-files').remove([path]);msg('driveMessage','Version history setup failed; upload rolled back: '+versionError.message);return}
  }
  $('authForm').onsubmit=async e=>{e.preventDefault();msg('authMessage','Signing in…');const {data,error}=await s.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)msg('authMessage',error.message);else render(data.session)};
  $('signUp').onclick=async()=>{const email=$('email').value.trim(),password=$('password').value;if(!email||password.length<8)return msg('authMessage','Enter a valid email and password of at least 8 characters.');msg('authMessage','Creating account…');const {data,error}=await s.auth.signUp({email,password,options:{emailRedirectTo:'https://vallytechsolutions-website.onrender.com/cloud/'}});msg('authMessage',error?error.message:(data.session?'Account created.':'Account created. Check your email to confirm.'));if(data.session)render(data.session)};
  $('claimOwner').onclick=async()=>{const button=$('claimOwner');button.disabled=true;button.textContent='Verifying…';msg('ownerMessage','Checking the verified account against the server-side owner allow-list…');const {data,error}=await s.functions.invoke('owner-bootstrap',{body:{}});if(error){msg('ownerMessage','Owner verification did not complete: '+error.message);button.disabled=false;button.textContent='Try owner verification again';return}await s.auth.refreshSession();const {data:{session}}=await s.auth.getSession();render(session);if(session?.user?.app_metadata?.role==='owner')msg('ownerMessage','Owner access verified. BizAssist and VallyTech Cloud remain separate products.');else{msg('ownerMessage','The server did not return an owner role. No owner access was granted.');button.disabled=false;button.textContent='Try owner verification again'}};
  $('signOut').onclick=async()=>{await s.auth.signOut();render(null)};
  $('folderForm').onsubmit=async e=>{e.preventDefault();const {data:{user}}=await s.auth.getUser(),name=$('folderName').value.trim();if(!name)return;const {error}=await s.from('folders').insert({owner_id:user.id,name,parent_id:null});if(error)msg('driveMessage',error.message);else{$('folderName').value='';msg('driveMessage','Folder created.');load()}};
  $('fileInput').onchange=async e=>{const {data:{user}}=await s.auth.getUser();for(const file of [...e.target.files]){msg('driveMessage','Uploading '+file.name+'…');await uploadNew(file,user)}e.target.value='';msg('driveMessage','Upload processing complete.');load()};
  s.auth.onAuthStateChange((_event,session)=>render(session));s.auth.getSession().then(({data})=>render(data.session));
})();