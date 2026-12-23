$ErrorActionPreference='Stop'
$src='D:\COURSE CIEBERSEGURIDAD\MODULO IV\Practicas\PROJECT'
$out='D:\COURSE CIEBERSEGURIDAD\MODULO IV\Practicas\PROJECT'

$core=Get-Content "$src\SOAR-CORE.json" -Raw|ConvertFrom-Json
$core.connections.'Analysis Accepted?'.main[0][0].node='Prepare Response Input'
if($core.nodes.name -notcontains 'Prepare Response Input'){$core.nodes += [pscustomobject]@{id='71d57d55-8a93-4c57-97bc-550f60f1fd00';name='Prepare Response Input';type='n8n-nodes-base.code';typeVersion=2;position=@(3400,-730);parameters=@{mode='runOnceForEachItem';jsCode="const job=`$('Load Pending Batches').item.json.job; return {json:{batch_id:job.batch_id,source_id:job.payload.source_id,source_type:job.payload.source_type}};"}}}
if($core.nodes.name -notcontains 'Execute SOAR-RESPONSE'){$core.nodes += [pscustomobject]@{id='9a5d6e65-0ed3-43ed-8abe-c5d12e49ea00';name='Execute SOAR-RESPONSE';type='n8n-nodes-base.executeWorkflow';typeVersion=1.1;position=@(3620,-730);onError='continueRegularOutput';alwaysOutputData=$true;parameters=@{source='database';workflowId=@{__rl=$true;mode='id';value="={{ `$(`'Load Pending Batches`').item.json.job.response_id }}"};mode='once';options=@{waitForSubWorkflow=$true}}}
if($core.nodes.name -notcontains 'Response Acknowledgement'){$core.nodes += [pscustomobject]@{id='b34a4f0d-a25b-4d38-ae98-bb8403623000';name='Response Acknowledgement';type='n8n-nodes-base.code';typeVersion=2;position=@(3840,-730);parameters=@{mode='runOnceForAllItems';jsCode="const result=`$input.first().json,job=`$('Load Pending Batches').item.json.job;const ok=result.status==='responded'&&result.batch_id===job.batch_id;return [{json:{acknowledged:ok,batch_id:job.batch_id}}];"}}}
if($core.nodes.name -notcontains 'Response Accepted?'){$core.nodes += [pscustomobject]@{id='c76b5e17-e436-43de-81a4-6ca000109000';name='Response Accepted?';type='n8n-nodes-base.if';typeVersion=2.4;position=@(4060,-730);parameters=@{conditions=@{options=@{caseSensitive=$true;leftValue='';typeValidation='strict';version=4};conditions=@(@{id='response-ack';leftValue='={{ $json.acknowledged }}';rightValue='';operator=@{type='boolean';operation='true';singleValue=$true}});combinator='and'};options=@{}}}}
$core.connections|Add-Member NoteProperty 'Prepare Response Input' @{main=@(@(@{node='Execute SOAR-RESPONSE';type='main';index=0}))} -Force
$core.connections|Add-Member NoteProperty 'Execute SOAR-RESPONSE' @{main=@(@(@{node='Response Acknowledgement';type='main';index=0}))} -Force
$core.connections|Add-Member NoteProperty 'Response Acknowledgement' @{main=@(@(@{node='Response Accepted?';type='main';index=0}))} -Force
$core.connections|Add-Member NoteProperty 'Response Accepted?' @{main=@(@(@{node='Delivery Accepted';type='main';index=0}),@(@{node='Delivery Failed';type='main';index=0}))} -Force
$core|ConvertTo-Json -Depth 100|Set-Content "$out\SOAR-CORE-PART2-FIXED.json" -Encoding utf8

$response=Get-Content "$src\SOAR-RESPONSE.json" -Raw|ConvertFrom-Json
($response.nodes|Where-Object name -eq 'Save Dashboard').parameters.query="INSERT INTO soar.dashboard(html) VALUES(`$1) ON CONFLICT(singleton) DO UPDATE SET html=EXCLUDED.html,updated_at=now() RETURNING updated_at;"
$response.nodes += [pscustomobject]@{id='c00d7712-81f9-423d-88fe-581f0010aa00';name='Response Acknowledgement';type='n8n-nodes-base.code';typeVersion=2;position=@(1540,80);parameters=@{mode='runOnceForAllItems';jsCode="const input=`$('Called by SOAR-CORE').first().json;return [{json:{status:'responded',batch_id:input.batch_id}}];"}}
$response.connections.'Alert Needed?'.main += ,@(@{node='Response Acknowledgement';type='main';index=0})
$response.connections|Add-Member NoteProperty 'Mark Notified' @{main=@(@(@{node='Response Acknowledgement';type='main';index=0}))} -Force
$response|ConvertTo-Json -Depth 100|Set-Content "$out\SOAR-RESPONSE-PART2-FIXED.json" -Encoding utf8

Copy-Item "$src\SOAR-ANALYSIS.json" "$out\SOAR-ANALYSIS-PART2-FIXED.json" -Force
Get-Item "$out\SOAR-CORE-PART2-FIXED.json","$out\SOAR-ANALYSIS-PART2-FIXED.json","$out\SOAR-RESPONSE-PART2-FIXED.json"|Select-Object Name,Length,LastWriteTime
