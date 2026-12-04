import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
export declare class AuthService {
    private readonly prisma;
    private readonly jwtService;
    constructor(prisma: PrismaService, jwtService: JwtService);
    private signUserToken;
    private sanitizeUser;
    login(username: string, password: string): Promise<{
        accessToken: string;
        user: any;
    }>;
    getDemoAccounts(): Promise<{
        title: string;
        id: string;
        name: string;
        username: string;
        department: string;
        role: import(".prisma/client").$Enums.UserRole;
    }[]>;
    switchDemoAccount(username: string): Promise<{
        accessToken: string;
        user: any;
    }>;
    getMe(userId: string): Promise<any>;
}
