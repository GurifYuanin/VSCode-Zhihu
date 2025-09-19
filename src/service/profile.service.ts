import * as vscode from "vscode";
import { SelfProfileAPI, ColumnAPI } from "../const/URL";
import { IProfile } from "../model/target/target";
import { sendRequest } from "./http.service";
import { IColumn } from "../model/publish/column.model";

export class ProfileService {
    public profile: IProfile;

    public async fetchProfile() {
        if ( !this.profile ) {
            const profile = await sendRequest( {
                uri: SelfProfileAPI,
                json: true,
                isGzip: false,
            } );
            // 未登录 401
            if ( profile?.error ) {
                return;
            }
            this.profile = profile;
        }
    }

    get name(): string {
        // This.fetchProfile();
        return this.profile ? this.profile.name : undefined;
    }

    get headline(): string {
        return this.profile ? this.profile.headline : undefined;
    }

    get avatarUrl(): string {
        return this.profile ? this.profile.avatar_url : undefined;
    }

    async getColumns(): Promise<IColumn[]> {
        if ( this.profile ) {
            return sendRequest( {
                uri: ColumnAPI( this.profile.url_token ),
                json: true,
                gzip: true,
                method: "get",
            } ).then( resp => {
                return resp.data.map( element => {
                    return element.column;
                } );
            } );
        } else {
            vscode.window.showWarningMessage( "请先登录！" );

            return Promise.resolve( null );
        }
    }
}
