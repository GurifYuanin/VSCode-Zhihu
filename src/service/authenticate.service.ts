import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import * as zhihuEncrypt from "zhihu-encrypt";
import * as cheerio from "cheerio";
import { DefaultHTTPHeader, LoginPostHeader, QRCodeOptionHeader, WeixinLoginHeader } from "../const/HTTP";
import { TemplatePath } from "../const/PATH";
import { CaptchaAPI, LoginAPI, SMSAPI, QRCodeAPI, UDIDAPI, WeixinLoginPageAPI, WeixinLoginQRCodeAPI, WeixinState, WeixinLoginRedirectAPI, JianshuWeixinLoginRedirectAPI } from "../const/URL";
import { ILogin, ISmsData } from "../model/login.model";
import { FeedTreeViewProvider } from "../treeview/feed-treeview-provider";
import { LoginEnum, LoginTypes, SettingEnum, JianshuLoginTypes } from "../const/ENUM";
import { AccountService } from "./account.service";
import { HttpService, clearCookie, sendRequest } from "./http.service";
import { ProfileService } from "./profile.service";
import { WebviewService } from "./webview.service";
import { getExtensionPath } from "../global/globa-var";
import { Output } from "../global/logger";
import { setCookie } from "../global/cookie";

const formurlencoded = require( "form-urlencoded" ).default;

export class AuthenticateService {
    constructor(
        protected profileService: ProfileService,
        protected accountService: AccountService,
        protected feedTreeViewProvider: FeedTreeViewProvider,
        protected webviewService: WebviewService ) {
    }
    public logout() {
        try {
            clearCookie();
            this.feedTreeViewProvider.refresh();
            // Fs.writeFileSync(path.join(getExtensionPath(), 'cookie.txt'), '');
        } catch ( error ) {
            console.log( error );
        }
        vscode.window.showInformationMessage( "注销成功！" );
    }

    public async login() {
        if ( this.accountService.isAuthenticated() ) {
            vscode.window.showInformationMessage( `你已经登录了哦~ ${this.profileService.name}` );

            return;
        }
        const result = await vscode.window.showInputBox( {
            password: true, // 将输入框显示为密码框以保护隐私
            placeHolder: "复制浏览器中的完整Cookie值",
            prompt: "请输入知乎Cookie",
        } );
        if ( result ) {
            setCookie( result );
            vscode.window.showInformationMessage( "知乎Cookie设置成功" );
            await this.profileService.fetchProfile();
            if ( this.profileService.profile ) {
                vscode.window.showInformationMessage( `登录成功${this.profileService.profile.name}` );
                this.feedTreeViewProvider.refresh();
            } else {
                vscode.window.showInformationMessage( "登录失败" );
            }

            return;
        }
        // ClearCookie();
        // Const selectedLoginType: LoginEnum = await vscode.window.showQuickPick<vscode.QuickPickItem & { value: LoginEnum }>(
        //     LoginTypes.map( type => {
        //         Return { value: type.value, label: type.ch, description: "" };
        //     } ),
        //     { placeHolder: "选择登录方式: " }
        // ).then( item => {
        //     Return item.value;
        // } );

        // If ( selectedLoginType == LoginEnum.password ) {
        //     This.passwordLogin();
        // } else if ( selectedLoginType == LoginEnum.sms ) {
        //     This.smsLogin();
        // } else if ( selectedLoginType == LoginEnum.qrcode ) {
        //     This.qrcodeLogin();
        // } else if ( selectedLoginType == LoginEnum.weixin ) {
        //     This.weixinLogin();
        // }
    }

    public async jianshuLogin() {
        const selectedLoginType: LoginEnum = await vscode.window.showQuickPick<vscode.QuickPickItem & { value: LoginEnum }>(
            JianshuLoginTypes.map( type => {
                return { value: type.value, label: type.ch, description: "" };
            } ),
            { placeHolder: "选择登录方式: " }
        ).then( item => {
            return item.value;
        } );

        if ( selectedLoginType == LoginEnum.weixin ) {
            this.jianshuWeixinLogin();
        }
    }

    public async passwordLogin() {
        let resp = await sendRequest( {
            uri: CaptchaAPI,
            method: "get",
            gzip: true,
            json: true,
        } );

        if ( resp.show_captcha ) {
            const captchaImg = await sendRequest( {
                uri: CaptchaAPI,
                method: "put",
                json: true,
                gzip: true,
            } );
            const base64Image = captchaImg.img_base64.replace( "\n", "" );
            fs.writeFileSync( path.join( getExtensionPath(), "./captcha.jpg" ), base64Image, "base64" );
            const panel = vscode.window.createWebviewPanel( "zhihu", "验证码", { viewColumn: vscode.ViewColumn.One, preserveFocus: true } );
            const imgSrc = panel.webview.asWebviewUri( vscode.Uri.file(
                path.join( getExtensionPath(), "./captcha.jpg" )
            ) );

            this.webviewService.renderHtml( {
                title: "验证码",
                showOptions: {
                    viewColumn: vscode.ViewColumn.One,
                    preserveFocus: true,
                },
                pugTemplatePath: path.join(
                    getExtensionPath(),
                    TemplatePath,
                    "captcha.pug"
                ),
                pugObjects: {
                    title: "验证码",
                    captchaSrc: imgSrc.toString(),
                    useVSTheme: vscode.workspace.getConfiguration( "zhihu" ).get( SettingEnum.useVSTheme ),
                },
            }, panel );

            do {
                var captcha: string | undefined = await vscode.window.showInputBox( {
                    prompt: "输入验证码",
                    placeHolder: "",
                    ignoreFocusOut: true,
                } );
                if ( !captcha ) {
                    return;
                }
                const headers = DefaultHTTPHeader;
                Object.assign( headers, {
                    cookie: fs.readFileSync,
                } );
                resp = await sendRequest( {
                    method: "POST",
                    uri: CaptchaAPI,
                    form: {
                        input_text: captcha,
                    },
                    json: true,
                    simple: false,
                    gzip: true,
                    resolveWithFullResponse: true,
                } );
                if ( resp.statusCode != 201 ) {
                    vscode.window.showWarningMessage( "请输入正确的验证码" );
                }
            } while ( resp.statusCode != 201 );
            Output( "验证码正确。", "info" );
            panel.dispose();
        }

        const phoneNumber: string | undefined = await vscode.window.showInputBox( {
            ignoreFocusOut: true,
            prompt: "输入手机号或邮箱",
            placeHolder: "",
        } );
        if ( !phoneNumber ) {
            return;
        }

        const password: string | undefined = await vscode.window.showInputBox( {
            ignoreFocusOut: true,
            prompt: "输入密码",
            placeHolder: "",
            password: true,
        } );
        if ( !password ) {
            return;
        }

        const loginData: ILogin = {
            client_id: "c3cef7c66a1843f8b3a9e6a1e3160e20",
            grant_type: "password",
            source: "com.zhihu.web",
            username: `+86${  phoneNumber}`,
            password,
            lang: "en",
            ref_source: "homepage",
            utm_source: "",
            captcha,
            timestamp: Math.round( new Date().getTime() ),
            signature: "",
        };

        loginData.signature = crypto.createHmac( "sha1", "d1b964811afb40118a12068ff74a12f4" )
        // .update(loginData.grant_type + loginData.client_id + loginData.source + loginData.timestamp.toString())
            .update( `password${  loginData.client_id  }${loginData.source  }${loginData.timestamp.toString()}` )
            .digest( "hex" );

        const encryptedFormData = zhihuEncrypt.loginEncrypt( formurlencoded( loginData ) );

        const loginResp = await sendRequest(
            {
                uri: LoginAPI,
                method: "post",
                body: encryptedFormData,
                gzip: true,
                resolveWithFullResponse: true,
                simple: false,
                headers: LoginPostHeader,
            } );

        this.profileService.fetchProfile().then( () => {
            if ( loginResp.statusCode == "201" ) {
                Output( `你好，${this.profileService.name}`, "info" );
                this.feedTreeViewProvider.refresh();
            } else if ( loginResp.statusCode == "401" ) {
                Output( `密码错误！${  loginResp.statusCode}`, "warn" );
            } else {
                Output( `登录失败！错误代码${  loginResp.statusCode}`, "warn" );
            }
        } );
    }

    public async smsLogin() {
        await sendRequest( {
            uri: "https://www.zhihu.com/signin",
        } );
        const phoneNumber: string | undefined = await vscode.window.showInputBox( {
            ignoreFocusOut: true,
            prompt: "输入手机号或邮箱",
            placeHolder: "",
        } );
        if ( !phoneNumber ) {
            return;
        }
        const smsData: ISmsData = {
            phone_no: `+86${  phoneNumber}`,
            sms_type: "text",
        };

        const encryptedFormData = zhihuEncrypt.smsEncrypt( formurlencoded( smsData ) );

        // Phone_no%3D%252B8618324748963%26sms_type%3Dtext
        const loginResp = await sendRequest(
            {
                uri: SMSAPI,
                method: "post",
                body: encryptedFormData,
                gzip: true,
                resolveWithFullResponse: true,
                simple: false,
                json: true,
            } );
        console.log( loginResp );
        const smsCaptcha: string | undefined = await vscode.window.showInputBox( {
            ignoreFocusOut: true,
            prompt: "输入短信验证码：",
            placeHolder: "",
        } );
    }

    public async qrcodeLogin() {
        await sendRequest( {
            uri: UDIDAPI,
            method: "post",
        } );
        const resp = await sendRequest( {
            uri: QRCodeAPI,
            method: "post",
            json: true,
            gzip: true,
            header: QRCodeOptionHeader,
        } );
        const qrcode = await sendRequest( {
            uri: `${QRCodeAPI}/${resp.token}/image`,
            encoding: null,
        } );
        fs.writeFileSync( path.join( getExtensionPath(), "qrcode.png" ), qrcode );
        const panel = vscode.window.createWebviewPanel( "zhihu", "验证码", { viewColumn: vscode.ViewColumn.One, preserveFocus: true } );
        const imgSrc = panel.webview.asWebviewUri( vscode.Uri.file(
            path.join( getExtensionPath(), "./qrcode.png" )
        ) );
        this.webviewService.renderHtml(
            {
                title: "二维码",
                showOptions: {
                    viewColumn: vscode.ViewColumn.One,
                    preserveFocus: true,
                },
                pugTemplatePath: path.join(
                    getExtensionPath(),
                    TemplatePath,
                    "qrcode.pug"
                ),
                pugObjects: {
                    title: "打开知乎 APP 扫一扫",
                    qrcodeSrc: imgSrc.toString(),
                    useVSTheme: vscode.workspace.getConfiguration( "zhihu" ).get( SettingEnum.useVSTheme ),
                },
            },
            panel
        );
        const intervalId = setInterval( () => {
            sendRequest( {
                uri: `${QRCodeAPI}/${resp.token}/scan_info`,
                json: true,
                gzip: true,
            } ).then(
                r => {
                    if ( r.status == 1 ) {
                        vscode.window.showInformationMessage( "请在手机上确认登录！" );
                    } else if ( r.user_id ) {
                        clearInterval( intervalId );
                        panel.dispose();
                        this.profileService.fetchProfile().then( () => {
                            vscode.window.showInformationMessage( `你好，${this.profileService.name}` );
                            this.feedTreeViewProvider.refresh();
                        } );
                    }
                }
            );
        }, 1000 );
        panel.onDidDispose( () => {
            console.log( "Window is disposed" );
            clearInterval( intervalId );
        } );
    }

    public async weixinLogin() {
        await sendRequest( {
            uri: "https://www.zhihu.com/signin?next=%2F",
        } );
        let uri = WeixinLoginRedirectAPI();
        const prefetch = await sendRequest( {
            uri,
            gzip: true,
            followRedirect: false,
            followAllRedirects: false,
            resolveWithFullResponse: true,
        } );
        uri = prefetch.headers.location;
        const html = await sendRequest( {
            uri,
            gzip: true,
        } );
        const reg = /state=(\w+)/g;
        const state = uri.match( reg )[0].replace( reg, "$1" );
        const $ = cheerio.load( html );
        const panel = vscode.window.createWebviewPanel( "zhihu", "微信登录", { viewColumn: vscode.ViewColumn.One, preserveFocus: true } );
        const imgSrc = WeixinLoginQRCodeAPI( $( "img" )[0].attribs.src );
        const uuid = imgSrc.match( /\/connect\/qrcode\/([\w\d]*)/ )[1];
        this.webviewService.renderHtml(
            {
                title: "二维码",
                showOptions: {
                    viewColumn: vscode.ViewColumn.One,
                    preserveFocus: true,
                },
                pugTemplatePath: path.join(
                    getExtensionPath(),
                    TemplatePath,
                    "qrcode.pug"
                ),
                pugObjects: {
                    title: "打开微信 APP 扫一扫",
                    qrcodeSrc: imgSrc,
                    useVSTheme: vscode.workspace.getConfiguration( "zhihu" ).get( SettingEnum.useVSTheme ),
                },
            },
            panel
        );

        const p = "https://lp.open.weixin.qq.com";

        var intervalId = setInterval( () => {
            this.weixinPolling( p, uuid, panel, state ).then( r => {
                if ( r ) {
                    clearInterval( intervalId );
                    panel.dispose();
                }
            } );

        }, 1000 );

        panel.onDidDispose( l => {
            clearInterval( intervalId );
        } );

        // This.weixinPolling(p, uuid, panel, state);
    }

    public async jianshuWeixinLogin() {
        let uri = JianshuWeixinLoginRedirectAPI();
        const prefetch = await sendRequest( {
            uri,
            gzip: true,
            followRedirect: false,
            followAllRedirects: false,
            resolveWithFullResponse: true,
        } );
        uri = prefetch.headers.location;
        const html = await sendRequest( {
            uri,
            gzip: true,
        } );
        const reg = /state=([\w%]+)/g;
        const state = uri.match( reg )[0].replace( reg, "$1" );
        const $ = cheerio.load( html );
        const panel = vscode.window.createWebviewPanel( "zhihu", "微信登录", { viewColumn: vscode.ViewColumn.One, preserveFocus: true } );
        const imgSrc = WeixinLoginQRCodeAPI( $( "img" )[0].attribs.src );
        const uuid = imgSrc.match( /\/connect\/qrcode\/([\w\d]*)/ )[1];
        this.webviewService.renderHtml(
            {
                title: "二维码",
                showOptions: {
                    viewColumn: vscode.ViewColumn.One,
                    preserveFocus: true,
                },
                pugTemplatePath: path.join(
                    getExtensionPath(),
                    TemplatePath,
                    "qrcode.pug"
                ),
                pugObjects: {
                    title: "打开微信 APP 扫一扫",
                    qrcodeSrc: imgSrc,
                    useVSTheme: vscode.workspace.getConfiguration( "zhihu" ).get( SettingEnum.useVSTheme ),
                },
            },
            panel
        );

        const p = "https://lp.open.weixin.qq.com";

        var intervalId = setInterval( () => {
            this.jianshuWeixinPolling( p, uuid, panel, state ).then( r => {
                if ( r ) {
                    clearInterval( intervalId );
                    panel.dispose();
                }
            } );

        }, 1000 );

        panel.onDidDispose( l => {
            clearInterval( intervalId );
            panel.dispose();
        } );

    }

    private async weixinPolling( p: string, uuid: string, panel: vscode.WebviewPanel, state: string ): Promise<boolean> {
        const weixinResp = await sendRequest( {
            uri: `${p  }/connect/l/qrconnect?uuid=${uuid}`,
            timeout: 6e4,
            resolveWithFullResponse: true,
            headers: WeixinLoginHeader( WeixinLoginPageAPI() ),
        } );
        let wx_errcode = "";
        let wx_code = "";

        // If (weixinResp.body && weixinResp.body.length > 0) {
        wx_errcode = weixinResp.body.match( /window\.wx_errcode=(\d+)/ )[1];
        wx_code = weixinResp.body.match( /window\.wx_code='(.*)'/ )[1];
        // }
        const g = parseInt( wx_errcode );
        switch ( g ) {
            case 405:
                var h = "https://www.zhihu.com/oauth/callback/wechat?action=login&amp;from=";
                h = h.replace( /&amp;/g, "&" );
                const r = await sendRequest( {
                    uri: h,
                    resolveWithFullResponse: true,
                    // Gzip: true,
                    headers: WeixinLoginHeader( WeixinLoginPageAPI() ),
                } );
                this.profileService.fetchProfile().then( () => {
                    Output( `你好，${this.profileService.name}`, "info" );
                    this.feedTreeViewProvider.refresh();
                } );
                panel.onDidDispose( () => {
                    console.log( "Window is disposed" );
                } );

                return Promise.resolve( true );
            case undefined:
                this.weixinPolling( p, uuid, panel, state );

                return Promise.resolve( false );
            default:
                Output( "请在微信上扫码， 点击确认！", "info" );

                return Promise.resolve( false );
				// This.weixinPolling(p, uuid, panel, state)
        }
    }

    private async jianshuWeixinPolling( p: string, uuid: string, panel: vscode.WebviewPanel, state: string ): Promise<boolean> {
        const weixinResp = await sendRequest( {
            uri: `${p  }/connect/l/qrconnect?uuid=${uuid}`,
            timeout: 6e4,
            resolveWithFullResponse: true,
            headers: WeixinLoginHeader( WeixinLoginPageAPI() ),
        } );
        let wx_code = "";
        let wx_errcode = "";
        if ( weixinResp.body && weixinResp.body.length > 0 ) {
            wx_errcode = weixinResp.body.match( /window\.wx_errcode=(\d+)/ )[1];
            wx_code = weixinResp.body.match( /window\.wx_code='(.*)'/ )[1];
        }
        const g = parseInt( wx_errcode );
        switch ( g ) {
            // "https://open.weixin.qq.com/connect/qrconnect?appid=wxe9199d568fe57fdd&client_id=wxe9199d568fe57fdd&redirect_uri=http%3A%2F%2Fwww.jianshu.com%2Fusers%2Fauth%2Fwechat%2Fcallback&response_type=code&scope=snsapi_login&state=%257B%257D"
            case 405:
                var h = "http://www.jianshu.com/users/auth/wechat/callback";
                // "http://www.jianshu.com/users/auth/wechat/callback?code=021jPsAa1isZkM1Z5zza1turAa1jPsAi&state=%7B%7D"
                h = h.replace( /&amp;/g, "&" ),
                h += `${h.includes( "?" ) ? "&" : "?"  }code=${  wx_code  }&state=${state}`;
                let r = await sendRequest( {
                    uri: h,
                    resolveWithFullResponse: true,
                    // Headers: WeixinLoginHeader(WeixinLoginPageAPI())
                } );
                // Request twice, don't know why, but jianshu does this way.
                r = await sendRequest( {
                    uri: h,
                    resolveWithFullResponse: true,
                    gzip: true,
                    // Headers: WeixinLoginHeader(WeixinLoginPageAPI())
                } );
                this.profileService.fetchProfile().then( () => {
                    Output( "你好，简书登录成功", "info" );
                    this.feedTreeViewProvider.refresh();
                } );
                panel.onDidDispose( () => {
                    console.log( "Window is disposed" );
                } );

                return Promise.resolve( true );
            case undefined:
                // This.weixinPolling(p, uuid, panel, state)
                return Promise.resolve( false );
            default:
                Output( "请在微信上扫码， 点击确认！", "info" );

                return Promise.resolve( false );
				// This.weixinPolling(p, uuid, panel, state)
        }
    }
}
