(function(){
  const c=window.VALLY_CLOUD_CONFIG,s=window.supabase.createClient(c.url,c.key),$=id=>document.getElementById(id);
  const auth=$('authPanel'),drive=$('drivePanel'),ownerPanel=$('ownerPanel'),ownerClaim=$('ownerClaim');
  $('year').textContent=new Date().getFullYear();
  const msg=(id,t)=>$(id).textContent=t,OWNER_EMAIL='vallytechsolutions.bizassist26@outlook.com';
  let serverOwnerVerified=false,ownerVerificationAttemptedFor=null;
  const safeName=name=>name.replace(/[\\\\/]/g,'_').replace(/[\\x00-\\x1f]/g,'_');
  function render(session){
    auth.classList.toggle('hidden',!!session);drive.classList.toggle('hidden',!session);
    if(!session){serverOwnerVerified=false;ownerVerificationAttemptedFor=null;ownerPanel.classList.add('hidden');ownerClaim.classList.add('hidden');return}
    const user=session.user,isOwner=!!(user.app_metadata&&user.app_metadata.role==='owner')||(serverOwnerVerified&&ownerVerificationAttemptedFor===user.id),isOwnerEmail=(user.email||'').toLowerCase()===OWNER_EMAIL;
    ownerPanel.classList.toggle('hidden',!isOwner);ownerClaim.classList.toggle('hidden',isOwner||!isOwnerEmail||!user.email_confirmed_at);
    $('accountLabel').textContent=user.email||'Signed in';load();
    if(!isOwner&&isOwnerEmail&&user.email_confirmed_at&&ownerVerificationAttemptedFor!==user.id){
      ownerVerificationAttemptedFor=user.id;
      Promise.resolve().then(()=>verifyOwner(session,false));
    }
  }
  async function verifyOwner(session,showButtonFeedback=true){
    const button=$('claimOwner');
    if(showButtonFeedback){button.disabled=true;button.textContent='Verifying…'}
    msg('ownerMessage','Checking your existing owner role securely with the server…');
    const {data,error}=await s.functions.invoke('owner-bootstrap',{body:{}});
    if(error||!data||data.ok!==true||data.role!=='owner'){
      serverOwnerVerified=false;
      msg('ownerMessage','Owner access could not be confirmed by the server: '+(error?.message||'unexpected verification response'));
      if(showButtonFeedback){button.disabled=false;button.textContent='Try owner verification again'}
      return;
    }
    serverOwnerVerified=true;
    ownerVerificationAttemptedFor=session.user.id;
    const {data:{session:refreshedSession}}=await s.auth.refreshSession();
    render(refreshedSession||session);
    msg('ownerMessage','Owner access verified by the server. Your BizAssist and VallyTech Cloud workspaces remain separate.');
  }
  async function load(){
    const {data:{user}}=await s.auth.getUser();
    if(!user)return;
    const [{data:folders,error:a},{data:files,error:b},{data:shares,error:c}]=await Promise.all([
      s.from('folders').select('id,name').order('name'),
      s.from('files').select('id,owner_id,name,size_bytes,storage_path,updated_at').order('created_at',{ascending:false}),
      s.from('file_shares').select('id,file_id,owner_id,shared_with_user_id,permission')
    ]);
    const list=$('fileList');list.replaceChildren();
    if(a||b||c){msg('driveMessage',(a||b||c).message);return}
    const {data:usage,error:usageError}=await s.rpc('vallytech_storage_usage_bytes');
    if(!usageError){const used=Number(usage)||0;msg('storageUsage',(used/1073741824).toFixed(2)+' GB of 1.00 GB used · '+Math.max(0,1073741824-used).toLocaleString()+' bytes remaining');}
    else msg('storageUsage','Storage allowance: 1 GB per account · usage display will appear after the quota update is active.');
    for(const f of folders||[]){const row=document.createElement('div');row.className='file-row';row.textContent='📁 '+f.name;list.append(row)}
    for(const f of files||[]){
      const row=document.createElement('div'),label=document.createElement('div'),small=document.createElement('small'),actions=document.createElement('div'),button=document.createElement('button');
      const owned=f.owner_id===user.id,recipientShares=(shares||[]).filter(share=>share.file_id===f.id&&share.owner_id===user.id);
      row.className='file-row';label.textContent=(owned?'📄 ':'↗ ')+f.name;small.textContent=(f.size_bytes||0).toLocaleString()+' bytes'+(owned?'':' · Shared with you');label.append(small);
      button.textContent='Download';button.onclick=()=>downloadPath(f.storage_path,f.name);actions.className='file-actions';actions.append(button);
      if(owned){
        const history=document.createElement('button'),replace=document.createElement('button'),picker=document.createElement('input'),share=document.createElement('button');
        history.textContent='History';history.className='secondary';history.onclick=()=>showHistory(f,row);
        replace.textContent='Replace';replace.className='secondary';picker.type='file';picker.hidden=true;picker.onchange=()=>{if(picker.files[0])replaceFile(f,picker.files[0]);picker.value=''};replace.onclick=()=>picker.click();
        share.textContent='Share';share.className='secondary';share.onclick=async()=>{const email=prompt('Share this file with the email address of an existing, confirmed VallyTech Cloud customer:');if(!email)return;share.disabled=true;try{const {data,error}=await s.functions.invoke('share-file',{body:{fileId:f.id,email}});if(error||!data?.ok){msg('driveMessage',error?.message||data?.error||'The file could not be shared.');return}msg('driveMessage','File shared privately with '+email.trim()+'.');load()}catch(error){msg('driveMessage','The file could not be shared: '+error.message)}finally{share.disabled=false}};
        actions.append(history,replace,picker,share);
        for(const existing of recipientShares){const revoke=document.createElement('button');revoke.textContent='Revoke access';revoke.className='secondary';revoke.onclick=async()=>{if(!confirm('Remove this customer’s access to '+f.name+'?'))return;const {error}=await s.from('file_shares').delete().eq('id',existing.id);if(error)msg('driveMessage','Could not revoke access: '+error.message);else{msg('driveMessage','File access revoked.');load()}};actions.append(revoke)}
      }
      row.append(label,actions);list.append(row);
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

  // Recovery packages are customer-scoped: Supabase RLS limits every query to the signed-in user.
  const RECOVERY_FORMAT='vallytech-cloud-recovery',RECOVERY_VERSION=1;
  function recoveryStatus(message){msg('recoveryMessage',message)}
  async function exportRecovery(){
    const button=$('exportRecovery');button.disabled=true;
    try{
      if(!window.JSZip)throw new Error('Recovery archive library did not load. Refresh and try again.');
      const {data:{user}}=await s.auth.getUser();if(!user)throw new Error('Please sign in again.');
      recoveryStatus('Preparing your private recovery package…');
      const [{data:folders,error:folderError},{data:files,error:fileError}]=await Promise.all([
        s.from('folders').select('id,name,parent_id,created_at').order('created_at'),
        s.from('files').select('id,name,folder_id,mime_type,size_bytes,storage_path,created_at,updated_at').eq('owner_id',user.id).order('created_at')
      ]);
      if(folderError||fileError)throw new Error((folderError||fileError).message);
      const {data:versions,error:versionError}=await s.from('file_versions').select('id,file_id,version_number,size_bytes,storage_path,created_at,created_by').order('version_number');
      if(versionError)throw new Error(versionError.message);
      const zip=new JSZip(),objects=zip.folder('objects'),manifest={format:RECOVERY_FORMAT,version:RECOVERY_VERSION,createdAt:new Date().toISOString(),folders:folders||[],files:[],versions:[]};
      let index=0,total=0;
      const versionRows=versions||[];
      for(const file of files||[]){
        const rows=versionRows.filter(v=>v.file_id===file.id);
        const effective=rows.length?rows:[{file_id:file.id,version_number:1,size_bytes:file.size_bytes,storage_path:file.storage_path,created_at:file.created_at,created_by:user.id}];
        const entries=[];
        for(const v of effective){
          recoveryStatus('Backing up '+file.name+' · version '+v.version_number+'…');
          const {data,error}=await s.storage.from('vallytech-customer-files').download(v.storage_path);
          if(error)throw new Error('Could not back up '+file.name+': '+error.message);
          if(data.size>52428800)throw new Error('A saved version of '+file.name+' exceeds the 50 MB recovery limit and was not exported.');
          total+=data.size;if(total>500*1024*1024)throw new Error('Recovery package exceeds the 500 MB browser export limit. Back up smaller groups of files.');
          const archivePath='objects/'+String(++index).padStart(6,'0')+'.bin';
          objects.file(archivePath,data);
          entries.push({version_number:v.version_number,size_bytes:v.size_bytes,archive_path:archivePath,created_at:v.created_at});
        }
        manifest.files.push({name:file.name,folder_id:file.folder_id,mime_type:file.mime_type,size_bytes:file.size_bytes,created_at:file.created_at,updated_at:file.updated_at,versions:entries,current_version:Math.max(...entries.map(v=>v.version_number))});
      }
      zip.file('manifest.json',JSON.stringify(manifest,null,2));
      recoveryStatus('Building recovery download package…');
      const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:3}});
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='vallytech-cloud-recovery-'+new Date().toISOString().slice(0,10)+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
      recoveryStatus('Recovery package downloaded. Keep it somewhere private and secure; it contains your files.');
    }catch(error){recoveryStatus('Backup not completed: '+error.message)}
    finally{button.disabled=false}
  }
  async function restoreRecoveryPackage(file){
    const button=$('restoreRecovery');button.disabled=true;const uploaded=[],createdFileIds=[],createdFolderIds=[];
    try{
      if(!window.JSZip)throw new Error('Recovery archive library did not load. Refresh and try again.');
      if(!file||file.size>550*1024*1024)throw new Error('Choose a valid recovery ZIP no larger than 550 MB.');
      if(!confirm('Restore this package into your current private workspace? Existing files will not be overwritten.'))return;
      const {data:{user}}=await s.auth.getUser();if(!user)throw new Error('Please sign in again.');
      recoveryStatus('Reading recovery package…');
      const zip=await JSZip.loadAsync(file),manifestEntry=zip.file('manifest.json');if(!manifestEntry)throw new Error('The ZIP does not contain a recovery manifest.');
      const manifest=JSON.parse(await manifestEntry.async('string'));
      if(manifest.format!==RECOVERY_FORMAT||manifest.version!==RECOVERY_VERSION||!Array.isArray(manifest.folders)||!Array.isArray(manifest.files)||manifest.folders.length>10000||manifest.files.length>10000)throw new Error('Unsupported or invalid VallyTech Cloud recovery package.');
      const folderIds=new Set();for(const folder of manifest.folders){if(!folder||typeof folder.id!=='string'||folderIds.has(folder.id)||typeof folder.name!=='string')throw new Error('The recovery package contains an invalid or duplicate folder entry.');folderIds.add(folder.id)}
      for(const item of manifest.files){if(!item||typeof item.name!=='string'||(item.folder_id&&!folderIds.has(item.folder_id))||!Array.isArray(item.versions)||!item.versions.length||item.versions.length>1000)throw new Error('The recovery package contains an invalid file or folder reference.');const numbers=new Set();for(const version of item.versions){if(!version||!Number.isInteger(Number(version.version_number))||Number(version.version_number)<1||numbers.has(Number(version.version_number))||typeof version.archive_path!=='string'||!zip.file(version.archive_path))throw new Error('The recovery package contains an invalid or duplicate saved version.');numbers.add(Number(version.version_number))}}
      let restoredBytes=0;const folderMap=new Map();
      for(const folder of manifest.folders){
        const id=crypto.randomUUID();
        const {error}=await s.from('folders').insert({id,owner_id:user.id,name:String(folder.name||'Recovered folder').slice(0,120),parent_id:null});
        if(error)throw new Error('Could not restore folder: '+error.message);
        folderMap.set(folder.id,id);createdFolderIds.push(id);
      }
      for(const folder of manifest.folders){if(folder.parent_id&&folderMap.has(folder.parent_id)){const {error}=await s.from('folders').update({parent_id:folderMap.get(folder.parent_id)}).eq('id',folderMap.get(folder.id));if(error)throw new Error('Could not restore folder hierarchy: '+error.message)}}
      for(const item of manifest.files){
        if(!Array.isArray(item.versions)||!item.versions.length)throw new Error('A file entry has no recoverable versions.');
        const fileId=crypto.randomUUID(),restoredVersions=[];
        if(item.versions.length>1000)throw new Error('A file has too many saved versions to restore safely.');
        for(const version of item.versions){
          const entry=zip.file(version.archive_path);if(!entry)throw new Error('Missing file data in recovery package: '+version.archive_path);
          const blob=await entry.async('blob');restoredBytes+=blob.size;if(blob.size>52428800)throw new Error('A recovered file exceeds the 50 MB per-file limit.');if(restoredBytes>500*1024*1024)throw new Error('Recovery package exceeds the 500 MB total restore limit.');
          const path=user.id+'/'+fileId+'/'+crypto.randomUUID()+'/'+safeName(item.name||'recovered-file');
          recoveryStatus('Restoring '+(item.name||'file')+'…');
          const {error:uploadError}=await s.storage.from('vallytech-customer-files').upload(path,blob,{upsert:false,contentType:item.mime_type||'application/octet-stream'});
          if(uploadError)throw new Error('Could not restore '+item.name+': '+uploadError.message);
          uploaded.push(path);restoredVersions.push({version_number:Number(version.version_number)||restoredVersions.length+1,storage_path:path,size_bytes:blob.size,created_at:version.created_at});
        }
        const current=restoredVersions.find(v=>v.version_number===Number(item.current_version))||restoredVersions[restoredVersions.length-1];
        const {error:fileError}=await s.from('files').insert({id:fileId,owner_id:user.id,name:String(item.name||'Recovered file').slice(0,255),folder_id:folderMap.get(item.folder_id)||null,storage_path:current.storage_path,mime_type:item.mime_type||'application/octet-stream',size_bytes:current.size_bytes});
        if(fileError)throw new Error('Could not restore file metadata: '+fileError.message);
        // Track the file immediately so a later version-row failure also rolls it back.
        createdFileIds.push(fileId);
        for(const version of restoredVersions){
          const {error}=await s.from('file_versions').insert({owner_id:user.id,file_id:fileId,version_number:version.version_number,storage_path:version.storage_path,size_bytes:version.size_bytes,created_by:user.id});
          if(error)throw new Error('Could not restore file version: '+error.message);
        }
      }
      recoveryStatus('Restore complete. '+createdFolderIds.length+' folders and '+createdFileIds.length+' files restored; original workspace files were left untouched. Shared files are not included in customer recovery packages.');
      await load();
    }catch(error){
      for(const id of createdFileIds)await s.from('files').delete().eq('id',id);
      for(const id of createdFolderIds.reverse())await s.from('folders').delete().eq('id',id);
      if(uploaded.length)await s.storage.from('vallytech-customer-files').remove(uploaded);
      recoveryStatus('Restore stopped and created records were rolled back where possible: '+error.message);
    }finally{button.disabled=false;$('restoreFile').value=''}
  }
  $('exportRecovery').onclick=exportRecovery;
  $('restoreRecovery').onclick=()=>$('restoreFile').click();
  $('restoreFile').onchange=()=>{const file=$('restoreFile').files[0];if(file)restoreRecoveryPackage(file)};
  $('authForm').onsubmit=async e=>{e.preventDefault();msg('authMessage','Signing in…');const {data,error}=await s.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)msg('authMessage',error.message);else render(data.session)};
  $('signUp').onclick=async()=>{const email=$('email').value.trim(),password=$('password').value;if(!email||password.length<8)return msg('authMessage','Enter a valid email and password of at least 8 characters.');msg('authMessage','Creating account…');const {data,error}=await s.auth.signUp({email,password,options:{emailRedirectTo:'https://vallytechsolutions-website.onrender.com/cloud/'}});msg('authMessage',error?error.message:(data.session?'Account created.':'Account created. Check your email to confirm.'));if(data.session)render(data.session)};
  $('claimOwner').onclick=async()=>{const {data:{session}}=await s.auth.getSession();if(session)await verifyOwner(session,true)};
  $('signOut').onclick=async()=>{await s.auth.signOut();render(null)};
  $('folderForm').onsubmit=async e=>{e.preventDefault();const {data:{user}}=await s.auth.getUser(),name=$('folderName').value.trim();if(!name)return;const {error}=await s.from('folders').insert({owner_id:user.id,name,parent_id:null});if(error)msg('driveMessage',error.message);else{$('folderName').value='';msg('driveMessage','Folder created.');load()}};
  $('fileInput').onchange=async e=>{const {data:{user}}=await s.auth.getUser();for(const file of [...e.target.files]){msg('driveMessage','Uploading '+file.name+'…');await uploadNew(file,user)}e.target.value='';msg('driveMessage','Upload processing complete.');load()};
  s.auth.onAuthStateChange((_event,session)=>render(session));s.auth.getSession().then(({data})=>render(data.session));
})();