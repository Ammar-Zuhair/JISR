import {chromium} from 'playwright';
const browser=await chromium.launch({executablePath:'/root/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome',headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:1100},deviceScaleFactor:1});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://127.0.0.1:3000');await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:'artifacts/home-desktop.png',fullPage:true});
await page.setViewportSize({width:390,height:844});await page.screenshot({path:'artifacts/home-mobile.png',fullPage:true});
console.log(JSON.stringify({title:await page.title(),errors,overflow:await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}))}));
await browser.close();
