import * as httpClient from "request-promise";
import { Cookie, CookieJar, Store } from "tough-cookie";
import { DefaultHTTPHeader } from "../const/HTTP";
import { ZhihuDomain } from "../const/URL";
import {
    getCookie,
    removeCookie,
} from "../global/cookie";
import { Output } from "../global/logger";
import { IProfile } from "../model/target/target";

interface CacheItem {
    url: string;
    data: any;
}

export class HttpService {
    public profile: IProfile;
    public xsrfToken: string;
    public cache = {};

    constructor() {}

    public async sendRequest( options ): Promise<any> {
        if ( options.headers == undefined ) {
            options.headers = DefaultHTTPHeader;
        }
        if ( this.xsrfToken ) {
            options.headers["x-xsrftoken"] = this.xsrfToken;
        }
        options.headers.cookie = getCookie();
        // TODO 暂时删除导致json乱码的压缩方式
        if ( !options.isGzip ) {
            delete options.headers["accept-encoding"];
        }
        let returnBody;
        if (
            options.resolveWithFullResponse == undefined ||
            options.resolveWithFullResponse == false
        ) {
            returnBody = true;
        } else {
            returnBody = false;
        }
        options.resolveWithFullResponse = true;

        options.simple = false;

        let resp;
        if ( !this.cache ) {
            this.cache = {};
        }
        try {
            console.warn( options );
            resp = await httpClient( options );
            console.warn( resp );
            if ( resp.headers["set-cookie"] ) {
                resp.headers["set-cookie"]
                    .map( c => {
                        return Cookie.parse( c );
                    } )
                    .forEach( ( c: Cookie ) => {
                        if ( c.key === "_xsrf" ) {
                            this.xsrfToken = c.value;
                        }
                    } );
            }
            if ( options.enableCache ) {
                this.cache[options.uri] = resp;
            }
        } catch ( error ) {
            console.error( error );
            // Vscode.window.showInformationMessage('请求错误');
            Output( error );

            return await Promise.resolve( null );
        }
        if ( returnBody ) {
            return Promise.resolve( resp.body );
        } else {
            return Promise.resolve( resp );
        }
    }

    public clearCookie() {
        removeCookie();
        this.xsrfToken = undefined;
    }

    public clearCache() {
        this.cache = {};
    }
}

const httpService = new HttpService();

export const sendRequest = httpService.sendRequest;
export const clearCookie = httpService.clearCookie;
export const clearCache = httpService.clearCache;
