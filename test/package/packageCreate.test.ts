/*
 * Copyright 2026, Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import path from 'node:path';
import fs from 'node:fs';
import { assert, expect } from 'chai';
import { instantiateContext, restoreContext, stubContext } from '@salesforce/core/testSetup';
import { Connection, SfProject } from '@salesforce/core';
import { env } from '@salesforce/kit';
import {
  createPackage,
  createPackageRequestFromContext,
  createPackageDirEntry,
  validateDistributionType,
} from '../../src/package/packageCreate';

const PACKAGING_NOT_ENABLED_MSG =
  "Can't create package. The Dev Hub you specified doesn't have the Second-Generation Managed Packages setting enabled. Enable this setting on your Dev Hub, and try again.";

const createOptions = {
  name: 'TestPkg',
  description: 'desc',
  path: 'force-app',
  packageType: 'Managed' as const,
  orgDependent: false,
  errorNotificationUsername: 'foo@bar.org',
  noNamespace: false,
};

async function setupProject(setup: (project: SfProject) => void = () => {}) {
  const project = await SfProject.resolve();
  const packageDirectories = [
    {
      path: 'force-app',
      default: true,
    },
  ];
  const packageAliases = {};
  project.getSfProjectJson().set('packageDirectories', packageDirectories);
  project.getSfProjectJson().set('packageAliases', packageAliases);
  setup(project);
  const projectDir = project.getPath();
  project
    .getSfProjectJson()
    .getContents()
    .packageDirectories?.forEach((dir) => {
      if (dir.path) {
        const packagePath = path.join(projectDir, dir.path);
        fs.mkdirSync(packagePath, { recursive: true });
      }
    });

  return project;
}

describe('packageCreate', () => {
  const $$ = instantiateContext();

  beforeEach(() => {
    stubContext($$);
  });

  afterEach(() => {
    restoreContext($$);
  });

  describe('_createPackage2RequestFromContext', () => {
    it('should return a valid request', async () => {
      $$.inProject(true);
      const project = await setupProject();
      const request = createPackageRequestFromContext(project, {
        name: 'test',
        description: 'test description',
        path: 'test/path',
        packageType: 'Managed',
        orgDependent: false,
        errorNotificationUsername: 'foo@bar.org',
        noNamespace: false,
      });
      expect(request).to.deep.equal({
        ContainerOptions: 'Managed',
        Description: 'test description',
        IsOrgDependent: false,
        Name: 'test',
        NamespacePrefix: '',
        PackageErrorUsername: 'foo@bar.org',
      });
    });
    it('should return a valid request for a namespace', async () => {
      $$.inProject(true);
      const project = await setupProject((proj) => {
        proj.getSfProjectJson().set('namespace', 'testNamespace');
      });
      const request = createPackageRequestFromContext(project, {
        name: 'test',
        description: 'test description',
        path: 'test/path',
        packageType: 'Managed',
        orgDependent: false,
        errorNotificationUsername: 'foo@bar.org',
        noNamespace: false,
      });
      expect(request).to.deep.equal({
        ContainerOptions: 'Managed',
        Description: 'test description',
        IsOrgDependent: false,
        Name: 'test',
        NamespacePrefix: 'testNamespace',
        PackageErrorUsername: 'foo@bar.org',
      });
    });
    it('should return a valid no namespace request for a namespaced package', async () => {
      $$.inProject(true);
      const project = await setupProject((proj) => {
        proj.getSfProjectJson().set('namespace', 'testNamespace');
      });
      const request = createPackageRequestFromContext(project, {
        name: 'test',
        description: 'test description',
        path: 'test/path',
        packageType: 'Managed',
        orgDependent: false,
        errorNotificationUsername: 'foo@bar.org',
        noNamespace: true,
      });
      expect(request).to.deep.equal({
        ContainerOptions: 'Managed',
        Description: 'test description',
        IsOrgDependent: false,
        Name: 'test',
        NamespacePrefix: '',
        PackageErrorUsername: 'foo@bar.org',
      });
    });
    it('should include DistributionType when provided', async () => {
      $$.inProject(true);
      const project = await setupProject();
      const request = createPackageRequestFromContext(project, {
        name: 'test',
        description: 'test description',
        path: 'test/path',
        packageType: 'Managed',
        orgDependent: false,
        errorNotificationUsername: 'foo@bar.org',
        noNamespace: false,
        distributionType: 'PublicSecure',
      });
      expect(request).to.deep.equal({
        ContainerOptions: 'Managed',
        Description: 'test description',
        DistributionType: 'PublicSecure',
        IsOrgDependent: false,
        Name: 'test',
        NamespacePrefix: '',
        PackageErrorUsername: 'foo@bar.org',
      });
    });
    it('should omit DistributionType when not provided so the backend can default it', async () => {
      $$.inProject(true);
      const project = await setupProject();
      const request = createPackageRequestFromContext(project, {
        name: 'test',
        description: 'test description',
        path: 'test/path',
        packageType: 'Managed',
        orgDependent: false,
        errorNotificationUsername: 'foo@bar.org',
        noNamespace: false,
      });
      expect(request).to.not.have.property('DistributionType');
    });
    describe('validateDistributionType', () => {
      const connWithApi = (apiVersion: string): Connection =>
        ({ getApiVersion: () => apiVersion } as unknown as Connection);

      it('is a no-op when no distribution type is provided', () => {
        expect(() => validateDistributionType(connWithApi('68.0'), undefined)).to.not.throw();
      });
      it('accepts CLI-settable values at API 68.0+', () => {
        expect(() => validateDistributionType(connWithApi('68.0'), 'PublicSecure')).to.not.throw();
        expect(() => validateDistributionType(connWithApi('68.0'), 'Limited')).to.not.throw();
      });
      it('throws for API version < 68.0', () => {
        try {
          validateDistributionType(connWithApi('67.0'), 'Limited');
          expect.fail('validateDistributionType did not throw for api version < 68.0');
        } catch (e) {
          assert(e instanceof Error);
          expect(e.message).to.include('distribution type').and.to.include('68.0');
        }
      });
      it('throws for a non-CLI-settable value (Public/Private)', () => {
        try {
          // 'Public' is a backend-only value; the CLI must reject it.
          validateDistributionType(connWithApi('68.0'), 'Public' as never);
          expect.fail('validateDistributionType did not throw for a backend-only value');
        } catch (e) {
          assert(e instanceof Error);
          expect(e.message).to.include('PublicSecure').and.to.include('Limited');
        }
      });
    });
    describe('createPackageDirEntry', () => {
      it('should return a valid new package directory entry - no existing entries', async () => {
        $$.inProject(true);
        const project = await setupProject((proj) => {
          proj.getSfProjectJson().set('packageDirectories', []);
        });

        const packageDirEntry = createPackageDirEntry(project, {
          name: 'test',
          description: 'test description',
          path: 'test/path',
          packageType: 'Managed',
          orgDependent: false,
          errorNotificationUsername: 'foo@bar.org',
          noNamespace: true,
        });
        expect(packageDirEntry).to.deep.equal({
          default: true,
          package: 'test',
          path: 'test/path',
          versionDescription: 'test description',
          versionName: 'ver 0.1',
          versionNumber: '0.1.0.NEXT',
        });
      });
      it('should return a valid new package directory entry - existing entries', async () => {
        $$.inProject(true);
        const project = await setupProject();

        const packageDirEntry = createPackageDirEntry(project, {
          name: 'test',
          description: 'test description',
          path: 'test/path',
          packageType: 'Managed',
          orgDependent: false,
          errorNotificationUsername: 'foo@bar.org',
          noNamespace: true,
        });
        expect(packageDirEntry).to.deep.equal({
          default: false,
          package: 'test',
          path: 'test/path',
          versionDescription: 'test description',
          versionName: 'ver 0.1',
          versionNumber: '0.1.0.NEXT',
        });
        expect(packageDirEntry).to.not.deep.equal(project.getSfProjectJson().getContents().packageDirectories[0]);
      });
      it('should return a valid modified package directory entry', async () => {
        $$.inProject(true);
        const project = await setupProject((proj) => {
          const packageDirectories = proj.getSfProjectJson().getContents().packageDirectories;
          packageDirectories.push({
            path: 'test/path',
            versionName: 'ver 0.1',
            versionNumber: '0.1.0.NEXT',
          });
          proj.getSfProjectJson().set('packageDirectories', packageDirectories);
        });
        const packageDirEntry = createPackageDirEntry(project, {
          name: 'test-01',
          description: 'test description',
          path: 'test/path',
          packageType: 'Managed',
          orgDependent: false,
          errorNotificationUsername: 'foo@bar.org',
          noNamespace: true,
        });
        expect(packageDirEntry).to.to.have.property('package', 'test-01');
        expect(packageDirEntry.package).to.not.be.true;
      });
    });
  });

  describe('createPackage 2GP-not-enabled handling', () => {
    // don't let a successful stub try to write to sfdx-project.json
    beforeEach(() => {
      env.setBoolean('SF_PROJECT_AUTOUPDATE_DISABLE_FOR_PACKAGE_CREATE', true);
    });
    afterEach(() => {
      env.unset('SF_PROJECT_AUTOUPDATE_DISABLE_FOR_PACKAGE_CREATE');
    });

    it('throws an actionable error when the Package2 create endpoint 404s (NOT_FOUND)', async () => {
      $$.inProject(true);
      const project = await setupProject();
      const notFound = new Error('The requested resource does not exist');
      notFound.name = 'NOT_FOUND';
      const conn = {
        tooling: {
          sobject: () => ({
            create: () => Promise.reject(notFound),
          }),
        },
      } as unknown as Connection;

      try {
        await createPackage(conn, project, createOptions);
        expect.fail('should have thrown');
      } catch (e) {
        expect((e as Error).message).to.equal(PACKAGING_NOT_ENABLED_MSG);
        // the raw NOT_FOUND text must not leak to the user
        expect((e as Error).message).to.not.include('requested resource');
      }
    });

    it('throws an actionable error when the create result reports NOT_FOUND', async () => {
      $$.inProject(true);
      const project = await setupProject();
      const conn = {
        tooling: {
          sobject: () => ({
            create: () =>
              Promise.resolve({
                success: false,
                id: undefined,
                errors: [{ errorCode: 'NOT_FOUND', message: 'The requested resource does not exist' }],
              }),
          }),
        },
      } as unknown as Connection;

      try {
        await createPackage(conn, project, createOptions);
        expect.fail('should have thrown');
      } catch (e) {
        expect((e as Error).message).to.equal(PACKAGING_NOT_ENABLED_MSG);
      }
    });

    it('rethrows unrelated create errors unchanged', async () => {
      $$.inProject(true);
      const project = await setupProject();
      const other = new Error('some other failure');
      other.name = 'INVALID_FIELD';
      const conn = {
        tooling: {
          sobject: () => ({
            create: () => Promise.reject(other),
          }),
        },
      } as unknown as Connection;

      try {
        await createPackage(conn, project, createOptions);
        expect.fail('should have thrown');
      } catch (e) {
        expect((e as Error).message).to.not.equal(PACKAGING_NOT_ENABLED_MSG);
        expect((e as Error).message).to.include('some other failure');
      }
    });
  });
});
