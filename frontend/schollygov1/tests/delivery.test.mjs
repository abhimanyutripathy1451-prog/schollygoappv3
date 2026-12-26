import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

test('student arena preserves issued IDs, order and feedback timing', async t => {
    process.env.TEST_MODE = "true";
    const server = await createServer({server:{host:'127.0.0.1',port:0,hmr:false},
        plugins:[{name:'delivery-test',configureServer(vite) {
            vite.middlewares.use('/__delivery',async (_,res)=>{
                res.setHeader('Content-Type','text/html');
                res.end(await vite.transformIndexHtml('/__delivery',
                    '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module" src="/tests/delivery.browser.tsx"></script></body></html>'));
            });
        }}]});
    t.after(()=>server.close());
    await server.listen();
    const browser = await chromium.launch(process.env.CHROME_BIN ?
        {executablePath:process.env.CHROME_BIN} : {channel:'chrome'});
    t.after(()=>browser.close());
    const questions = ['mcq','msq','true_false'].map((question_type,i)=>({
        question_type,question_id:i+1,issued_question_id:i+10,sequence_order:i+1,
        content_format_version:'markdown-v1',
        question_text:'**Algebra**\nFind ++the value++ of $x$ when $2x=8$.',
        options:(i===2?[0,1]:[2,3,1,0]).map(n=>({id:'opt_'+n,
            text:i===2?['True','False'][n]:['$2$','$3$','**Four** ($4$)','$5$'][n]}))
    }));
    for (const mode of ['topic','chapter']) {
        const page=await browser.newPage({viewport:{width:mode==='topic'?360:1280,height:850}});
        const errors=[];
        page.on('pageerror', error=>errors.push(error.message));
        page.setDefaultTimeout(7000);
        const sent=[];
        const reviews=[];
        const items=Array.from({length:10},(_,i)=>({
            issued_question_id:10+i,
            question:{...questions[i%3],issued_question_id:10+i,sequence_order:i+1},
            response_status:i===2?'skipped':i===3?'unanswered':'answered',
            is_correct:i===2||i===3?null:i!==1,
            selected_option_ids:i===2||i===3?[]:i===1?['opt_2','opt_1']:i%3===2?['opt_0']:['opt_2'],
            correct_answers:i%3===2?['opt_0']:i%3===1?['opt_2','opt_3']:['opt_2'],
            explanation:'**Solution**\n\nDivide both sides by $2$ to get $x=4$.'
        }));
        items[1].question={...items[1].question,question_text:'Choose both ++even++ values.',
            question_image_url:'/question-assets/missing.png',question_image_alt:'Number chart',
            options:items[1].question.options.map((opt,i)=>({...opt,text:['4','6','3','5'][i]}))};
        items[2].question.question_text='The value of $x$ is **four** when $2x=8$.';
        items[3].explanation='```js\ni++ '+ 'x'.repeat(180)+'\n```\n\n|Header|Value|\n|---|---|\n|x|'+
            'long'.repeat(70)+'|\n\n$$'+'x+'.repeat(100)+'1$$\n\n<script>alert(1)</script>';
        items[3].question.question_image_url='https://example.invalid/bad.png';
        items[3].question.question_image_alt='External';
        items[4].question=null;
        items[5].question={...items[5].question,question_image_url:'/question-assets/plot.png',
            question_image_alt:'Frozen diagram',options:items[5].question.options.map((opt,i)=>i ? opt :
                {...opt,image_url:'/question-assets/option.png',image_alt:'Frozen option'})};
        await page.route(/\/question-assets\/(plot|option)\.png$/,route=>route.fulfill({
            contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
        }));
        await page.route('**/question-assets/missing.png',route=>route.fulfill({status:404}));
        await page.route('**/api/v2/**', route=>{
            const req=route.request();
            if(req.url().endsWith('/complete')) return route.fulfill({json:{
                status:'completed',score:7,total_questions:10,earned_xp:0,results:[],reward:{}}});
            if(req.url().endsWith('/review')){
                reviews.push(req.method());
                if(reviews.length===1) return route.fulfill({status:503});
                return route.fulfill({json:items});
            }
            if(req.url().includes('/answers/')){
                const index=sent.push(req.postDataJSON().selected_option_ids)-1;
                return route.fulfill({json:{status:'active',ready_to_complete:index===2,
                    next_question:questions[index+1],feedback:mode==='topic'?
                        {is_correct:true,correct_answers:['opt_2'],explanation:'**Divide** by $2$.'}:undefined}});
            }
            return route.fulfill({json:req.url().includes('/auth/')?{username:'fixture'}:
                {session_id:'test',question:questions[0],total_questions:10}});
        });
        await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/__delivery?'+mode);
        const buttons=page.getByRole('group',{name:'Answer options'}).getByRole('button');
        for(let i=0;i<3;i++){
            await buttons.first().waitFor();
            assert.equal(await buttons.count(),i===2?2:4);
            if(i===2) assert.match(await buttons.first().innerText(),/True/);
            if(!i) {
                assert.equal(await page.locator('u').innerText(),'the value');
                assert.equal(await page.locator('.academic-option strong').innerText(),'Four');
                await page.evaluate(()=>document.fonts.ready);
                assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),page.viewportSize().width);
                if(process.env.R05_CAPTURE) await page.screenshot({path:process.env.R05_CAPTURE+'/'+mode+'.png'});
            }
            await buttons.first().press('Space');
            if(i===1) await buttons.nth(2).click();
            await page.getByRole('button',{name:/Check Answer|Submit Answer/i}).click();
            const next=page.getByRole('button',{name:/Next Question|Finish and Save/i});
            await next.waitFor();
            assert.equal(await page.locator('.academic-explanation strong').count(),mode==='topic'?1:0);
            if(i<2) await next.click();
        }
        assert.deepEqual(sent,[['opt_2'],['opt_2','opt_1'],['opt_0']]);
        await t.test(mode+' completed review uses committed answers',async()=>{
            assert.deepEqual(reviews,[]);
            await page.getByRole('button',{name:/Finish and Save/i}).click();
            const review=page.getByRole('button',{name:/Review Answers/i});
            await review.waitFor();
            assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuenow'),'7');
            const capture=async name=>{
                await page.evaluate(()=>document.fonts.ready);
                assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),page.viewportSize().width);
                if(process.env.R06_CAPTURE) await page.screenshot({fullPage:true,
                    path:process.env.R06_CAPTURE+'/M02-R06-'+name+'-'+page.viewportSize().width+'.png'});
            };
            await capture('result');
            if(mode==='topic'){
                await page.setViewportSize({width:768,height:1024});
                await capture('result');
                await page.setViewportSize({width:360,height:850});
            }
            await review.click();
            await page.getByText(/Unable to load answers/).waitFor();
            await review.click();
            const card=page.getByRole('article');
            await card.waitFor();
            const rows=card.locator('ol > li');
            assert.match(await rows.first().innerText(),/Four/);
            assert.match(await rows.first().innerText(),/Selected and correct/);
            assert.equal(await card.locator('u').innerText(),'the value');
            assert.equal(await card.locator('.academic-explanation strong').innerText(),'Solution');
            await capture('review');
            await page.setViewportSize({width:768,height:1024});
            if(mode==='topic') await capture('review');
            await page.setViewportSize({width:360,height:800});
            const next=page.getByRole('button',{name:/^Next$/i});
            await next.press('Enter');
            await card.getByText(/Image unavailable/).waitFor();
            assert.match(await card.locator('h2').innerText(),/Incorrect/);
            assert.match(await rows.nth(1).innerText(),/Correct answer/);
            assert.match(await rows.nth(2).innerText(),/Selected and incorrect/);
            await next.click();
            assert.equal(await rows.count(),2);
            assert.match(await card.locator('h2').innerText(),/Skipped/);
            await next.click();
            assert.match(await card.locator('h2').innerText(),/Unanswered/);
            assert.equal(await card.locator('script,img').count(),0);
            assert.equal(await card.locator('table').count(),1);
            assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
            await next.click();
            await card.getByText(/original question is unavailable/).waitFor();
            await next.click();
            await card.getByAltText('Frozen diagram').waitFor();
            await card.getByAltText('Frozen option').waitFor();
            await page.getByRole('button',{name:/Previous/i}).click();
            await page.getByRole('button',{name:/Back to result/i}).click();
            await review.click();
            await card.waitFor();
            assert.deepEqual(reviews,['GET','GET']);
            assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('Solution')),false);
        });
        assert.deepEqual(errors,[]);
        await page.close();
    }
});
